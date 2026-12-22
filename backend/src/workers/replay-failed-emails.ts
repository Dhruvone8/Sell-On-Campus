import { prisma, disconnectDatabase } from "../lib/prisma.js";
import { emailQueue } from "../lib/queue/email.queue.js";
import { connectQueueConnection, closeQueueConnections } from "../lib/queue/connection.js";
import { Prisma } from "../generated/prisma/client.js";
import type { EmailType } from "../generated/prisma/client.js";

const VALID_EMAIL_TYPES = new Set<EmailType>([
    "WELCOME_EMAIL",
    "UNREAD_MESSAGE_REMINDER",
    "REPORT_ALERT",
    "MODERATION_WARNING",
    "LISTING_REMOVED",
    "ACCOUNT_SUSPENSION",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getArg(name: string): string | undefined {
    const prefix = `--${name}=`;
    const match = process.argv.find((arg) => arg.startsWith(prefix));
    return match !== undefined ? match.slice(prefix.length).trim() : undefined;
}

const dryRun = process.argv.includes("--dry-run");
const idFilter = getArg("id");
const typeArg = getArg("type");
const limitArg = getArg("limit");

if (idFilter !== undefined && !UUID_RE.test(idFilter)) {
    console.error(`Invalid --id value: "${idFilter}". Must be a valid UUID.`);
    process.exit(1);
}

if (typeArg !== undefined && !VALID_EMAIL_TYPES.has(typeArg as EmailType)) {
    console.error(`Invalid --type value: "${typeArg}". Allowed: ${Array.from(VALID_EMAIL_TYPES).join(", ")}`);
    process.exit(1);
}

if (limitArg !== undefined && !/^\d+$/.test(limitArg)) {
    console.error(`Invalid --limit value: "${limitArg}". Must be an integer between 1 and 500.`);
    process.exit(1);
}

const limit = limitArg !== undefined ? Number.parseInt(limitArg, 10) : 50;
if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    console.error("Invalid --limit value: must be an integer between 1 and 500");
    process.exit(1);
}

async function main() {
    const failedRows = await prisma.emailOutbox.findMany({
        where: {
            status: "FAILED",
            ...(idFilter !== undefined ? { id: idFilter } : {}),
            ...(typeArg !== undefined ? { type: typeArg as EmailType } : {}),
        },
        orderBy: { updatedAt: "asc" },
        take: limit,
        select: {
            id: true,
            type: true,
            dedupeKey: true,
            attempts: true,
            lastError: true,
            updatedAt: true,
        },
    });

    if (failedRows.length === 0) {
        console.log("[ReplayEmails] No matching FAILED EmailOutbox rows found.");
        return;
    }

    console.log(`[ReplayEmails] Found ${failedRows.length} FAILED row(s):`);
    for (const row of failedRows) {
        console.log(
            `  - ${row.id} | ${row.type} | attempts=${row.attempts} | updatedAt=${row.updatedAt.toISOString()} | lastError=${row.lastError ?? "none"}`
        );
    }

    if (dryRun) {
        console.log("[ReplayEmails] --dry-run specified; no rows modified.");
        return;
    }

    await connectQueueConnection();

    let replayedCount = 0;
    let skippedConflictCount = 0;
    let skippedQueueCount = 0;
    const queuedUnreadDedupeKeys = new Set<string>();

    for (const row of failedRows) {
        if (row.type === "UNREAD_MESSAGE_REMINDER" && row.dedupeKey) {
            if (queuedUnreadDedupeKeys.has(row.dedupeKey)) {
                console.warn(
                    `[ReplayEmails] Skipping ${row.id}: another failed reminder with dedupeKey="${row.dedupeKey}" was already replayed in this batch.`
                );
                skippedConflictCount++;
                continue;
            }

            const existingActive = await prisma.emailOutbox.findFirst({
                where: {
                    id: { not: row.id },
                    type: "UNREAD_MESSAGE_REMINDER",
                    dedupeKey: row.dedupeKey,
                    status: { in: ["PENDING", "DISPATCHED"] },
                },
                select: { id: true, status: true },
            });

            if (existingActive) {
                console.warn(
                    `[ReplayEmails] Skipping ${row.id}: active reminder ${existingActive.id} (${existingActive.status}) already exists for dedupeKey="${row.dedupeKey}".`
                );
                skippedConflictCount++;
                continue;
            }
        }

        const jobId = `email-outbox-${row.id}`;
        try {
            const job = await emailQueue.getJob(jobId);
            if (job) {
                const state = await job.getState();
                if (state === "failed") {
                    await job.remove();
                    console.log(`[ReplayEmails] Removed retained failed BullMQ job ${jobId}.`);
                } else {
                    console.warn(
                        `[ReplayEmails] Skipping ${row.id}: BullMQ job ${jobId} is currently in state "${state}".`
                    );
                    skippedQueueCount++;
                    continue;
                }
            }
        } catch (queueError) {
            console.error(`[ReplayEmails] Skipping ${row.id}: failed to inspect/remove BullMQ job ${jobId}:`, queueError);
            skippedQueueCount++;
            continue;
        }

        try {
            const updated = await prisma.emailOutbox.updateMany({
                where: {
                    id: row.id,
                    status: "FAILED",
                },
                data: {
                    status: "PENDING",
                    attempts: 0,
                    lastError: null,
                    dispatchedAt: null,
                    scheduledFor: null,
                },
            });

            if (updated.count > 0) {
                replayedCount++;
                if (row.type === "UNREAD_MESSAGE_REMINDER" && row.dedupeKey) {
                    queuedUnreadDedupeKeys.add(row.dedupeKey);
                }
            }
        } catch (dbError) {
            if (dbError instanceof Prisma.PrismaClientKnownRequestError && dbError.code === "P2002") {
                console.warn(
                    `[ReplayEmails] Skipping ${row.id}: unique conflict with an active reminder (dedupeKey="${row.dedupeKey ?? "null"}").`
                );
                skippedConflictCount++;
                continue;
            }
            throw dbError;
        }
    }

    console.log(
        `[ReplayEmails] Done: replayed=${replayedCount}, skippedConflict=${skippedConflictCount}, skippedQueue=${skippedQueueCount}.`
    );
}

main()
    .catch((error) => {
        console.error("[ReplayEmails] Failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (!dryRun) {
            await emailQueue.close().catch(() => {});
            await closeQueueConnections().catch(() => {});
        }
        await disconnectDatabase();
    });
