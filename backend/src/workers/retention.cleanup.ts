import { prisma } from "../lib/prisma.js";

const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const INITIAL_DELAY_MS = 60 * 1000; // 1 minute after startup
const BATCH_SIZE = 500;
const MAX_BATCHES_PER_TABLE = 10;

const VERIFICATION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // Keep 7 days for activity inspection
const REFRESH_TOKEN_REVOKED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const EMAIL_OUTBOX_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

let startupTimer: NodeJS.Timeout | null = null;
let cleanupInterval: NodeJS.Timeout | null = null;
let isRunning = false;

async function deleteInBatches(
    findBatch: () => Promise<{ id: string }[]>,
    deleteBatch: (ids: string[]) => Promise<{ count: number }>
): Promise<number> {
    let totalDeleted = 0;

    for (let i = 0; i < MAX_BATCHES_PER_TABLE; i++) {
        const rows = await findBatch();
        if (rows.length === 0) break;

        const result = await deleteBatch(rows.map((r) => r.id));
        totalDeleted += result.count;

        if (rows.length < BATCH_SIZE) break;
    }

    return totalDeleted;
}

export async function runRetentionCleanup(): Promise<void> {
    if (isRunning) return;
    isRunning = true;

    const now = Date.now();
    const verificationCutoff = new Date(now - VERIFICATION_RETENTION_MS);
    const revokedTokenCutoff = new Date(now - REFRESH_TOKEN_REVOKED_RETENTION_MS);
    const nowDate = new Date(now);
    const outboxCutoff = new Date(now - EMAIL_OUTBOX_RETENTION_MS);

    try {
        try {
            const deleted = await deleteInBatches(
                () =>
                    prisma.verification.findMany({
                        where: {
                            OR: [
                                { expiresAt: { lt: verificationCutoff } },
                                { verifiedAt: { lt: verificationCutoff } },
                            ],
                        },
                        select: { id: true },
                        take: BATCH_SIZE,
                    }),
                (ids) => prisma.verification.deleteMany({ where: { id: { in: ids } } })
            );
            if (deleted > 0) {
                console.log(`[RetentionCleanup] Deleted ${deleted} old Verification row(s).`);
            }
        } catch (err) {
            console.error("[RetentionCleanup] Failed cleaning Verification rows:", err);
        }

        try {
            const deleted = await deleteInBatches(
                () =>
                    prisma.refreshToken.findMany({
                        where: {
                            OR: [
                                { expiresAt: { lt: nowDate } },
                                { revokedAt: { lt: revokedTokenCutoff } },
                            ],
                        },
                        select: { id: true },
                        take: BATCH_SIZE,
                    }),
                (ids) => prisma.refreshToken.deleteMany({ where: { id: { in: ids } } })
            );
            if (deleted > 0) {
                console.log(`[RetentionCleanup] Deleted ${deleted} expired/revoked RefreshToken row(s).`);
            }
        } catch (err) {
            console.error("[RetentionCleanup] Failed cleaning RefreshToken rows:", err);
        }

        try {
            const deleted = await deleteInBatches(
                () =>
                    prisma.emailOutbox.findMany({
                        where: {
                            status: { in: ["SENT", "CANCELLED"] },
                            updatedAt: { lt: outboxCutoff },
                        },
                        select: { id: true },
                        take: BATCH_SIZE,
                    }),
                (ids) => prisma.emailOutbox.deleteMany({ where: { id: { in: ids } } })
            );
            if (deleted > 0) {
                console.log(`[RetentionCleanup] Deleted ${deleted} old EmailOutbox row(s).`);
            }
        } catch (err) {
            console.error("[RetentionCleanup] Failed cleaning EmailOutbox rows:", err);
        }
    } finally {
        isRunning = false;
    }
}

export function startRetentionCleanup(): void {
    if (startupTimer || cleanupInterval) return;

    startupTimer = setTimeout(() => {
        startupTimer = null;
        void runRetentionCleanup();

        cleanupInterval = setInterval(() => {
            void runRetentionCleanup();
        }, CLEANUP_INTERVAL_MS);
        cleanupInterval.unref();
    }, INITIAL_DELAY_MS);
    startupTimer.unref();

    console.log("[RetentionCleanup] Scheduled (every 6h; Verification kept 7d).");
}

export function stopRetentionCleanup(): void {
    if (startupTimer) {
        clearTimeout(startupTimer);
        startupTimer = null;
    }
    if (cleanupInterval) {
        clearInterval(cleanupInterval);
        cleanupInterval = null;
    }
    console.log("[RetentionCleanup] Stopped.");
}
