import { prisma } from "../lib/prisma.js";
import { emailQueue } from "../lib/queue/email.queue.js";
import type { UnreadMessageReminderPayload } from "../services/email/email.service.js";

const BATCH_SIZE = 20;
const POLL_INTERVAL = 5000;
const STALE_DISPATCH_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
const RECONCILIATION_INTERVAL_TICKS = 12; // Reconcile every ~60 seconds (12 * 5000ms)
const MAX_RECONCILE_ATTEMPTS = 5;

let dispatcherInterval: NodeJS.Timeout | null = null;
let isDispatching = false;
let tickCount = 0;

async function dispatchPendingEmails() {
    // Atomically claim PENDING rows using FOR UPDATE SKIP LOCKED so multiple
    // backend replicas never scan or enqueue the same batch concurrently.
    const claimedEmails = await prisma.$transaction(async (tx) => {
        return tx.$queryRaw<{ id: string; type: string }[]>`
            UPDATE "EmailOutbox"
            SET "status" = 'DISPATCHED',
                "dispatchedAt" = NOW(),
                "updatedAt" = NOW()
            WHERE "id" IN (
                SELECT "id"
                FROM "EmailOutbox"
                WHERE "status" = 'PENDING'
                  AND ("scheduledFor" IS NULL OR "scheduledFor" <= NOW())
                ORDER BY "createdAt" ASC
                LIMIT ${BATCH_SIZE}
                FOR UPDATE SKIP LOCKED
            )
            RETURNING "id", "type"::text AS "type"
        `;
    });

    for (const email of claimedEmails) {
        try {
            await emailQueue.add(
                email.type,
                {
                    outboxId: email.id,
                },
                {
                    jobId: `email-outbox-${email.id}`,
                }
            );

            console.log(`[EmailDispatcher] Dispatched Email: ${email.id}`);
        } catch (error) {
            console.error(`[EmailDispatcher] Failed to enqueue email ${email.id}; reverting to PENDING:`, error);
            await prisma.emailOutbox.updateMany({
                where: { id: email.id, status: "DISPATCHED" },
                data: { status: "PENDING", dispatchedAt: null },
            }).catch((revertErr) => {
                console.error(`[EmailDispatcher] Failed to revert email ${email.id} to PENDING:`, revertErr);
            });
        }
    }
}

async function reconcileStaleDispatchedEmails() {
    try {
        const staleThreshold = new Date(Date.now() - STALE_DISPATCH_THRESHOLD_MS);

        const staleEmails = await prisma.emailOutbox.findMany({
            where: {
                status: "DISPATCHED",
                dispatchedAt: {
                    lte: staleThreshold,
                },
            },
            orderBy: {
                dispatchedAt: "asc",
            },
            take: BATCH_SIZE,
        });

        if (staleEmails.length === 0) return;

        console.log(`[EmailDispatcher] Found ${staleEmails.length} stale DISPATCHED email(s). Reconciling...`);

        for (const email of staleEmails) {
            const jobId = `email-outbox-${email.id}`;

            try {
                const job = await emailQueue.getJob(jobId);

                if (!job) {
                    // Job is not in BullMQ (lost in Redis, crash, or eviction)
                    if (email.type === "WELCOME_EMAIL") {
                        const user = await prisma.user.findUnique({
                            where: { id: email.userId },
                            select: { welcomeEmailSentAt: true },
                        });

                        if (user?.welcomeEmailSentAt) {
                            console.log(`[EmailDispatcher] User ${email.userId} already received welcome email. Marking outbox as SENT.`);
                            await prisma.emailOutbox.update({
                                where: { id: email.id },
                                data: {
                                    status: "SENT",
                                    sentAt: user.welcomeEmailSentAt,
                                },
                            });
                            continue;
                        }
                    }

                    // Cap reconciliation re-queues so repeated Redis evictions cannot loop forever
                    if (email.attempts >= MAX_RECONCILE_ATTEMPTS) {
                        console.error(
                            `[EmailDispatcher] Email ${email.id} exceeded max reconciliation attempts (${MAX_RECONCILE_ATTEMPTS}). Marking FAILED.`
                        );
                        await prisma.emailOutbox.updateMany({
                            where: {
                                id: email.id,
                                status: { notIn: ["SENT", "CANCELLED"] },
                            },
                            data: {
                                status: "FAILED",
                                lastError: `Exceeded max reconciliation re-queue attempts (${MAX_RECONCILE_ATTEMPTS})`,
                            },
                        });
                        continue;
                    }

                    // Re-queue missing job (UNREAD_MESSAGE_REMINDER re-verifies unread/push state in worker)
                    console.warn(`[EmailDispatcher] Job ${jobId} not found in BullMQ. Re-queueing stale email ${email.id}...`);

                    await emailQueue.add(
                        email.type,
                        {
                            outboxId: email.id,
                        },
                        {
                            jobId,
                        }
                    );

                    await prisma.emailOutbox.update({
                        where: { id: email.id },
                        data: {
                            dispatchedAt: new Date(),
                            attempts: { increment: 1 },
                        },
                    });

                    console.log(`[EmailDispatcher] Successfully re-queued email ${email.id}.`);
                    continue;
                }

                const state = await job.getState();

                if (state === "failed") {
                    // Terminal failure in BullMQ, but DB update failed previously (e.g. Postgres outage)
                    console.warn(`[EmailDispatcher] Job ${jobId} failed in BullMQ. Reconciling DB status to FAILED.`);

                    await prisma.emailOutbox.updateMany({
                        where: {
                            id: email.id,
                            status: { notIn: ["SENT", "CANCELLED"] },
                        },
                        data: {
                            status: "FAILED",
                            attempts: job.attemptsMade,
                            lastError: job.failedReason || "Job exhausted retries in BullMQ (reconciled)",
                        },
                    });
                } else if (state === "completed") {
                    // Job completed in BullMQ, but DB update was lost or interrupted
                    const outcome = (job.returnvalue as { outcome?: string } | undefined)?.outcome;

                    if (email.type === "WELCOME_EMAIL") {
                        console.log(`[EmailDispatcher] Job ${jobId} is completed in BullMQ. Reconciling DB status to SENT.`);
                        await prisma.$transaction([
                            prisma.emailOutbox.update({
                                where: { id: email.id },
                                data: {
                                    status: "SENT",
                                    sentAt: new Date(),
                                },
                            }),
                            prisma.user.update({
                                where: { id: email.userId },
                                data: {
                                    welcomeEmailSentAt: new Date(),
                                },
                            }),
                        ]);
                    } else if (email.type === "UNREAD_MESSAGE_REMINDER") {
                        if (outcome === "cancelled") {
                            console.log(`[EmailDispatcher] Job ${jobId} was cancelled in worker. Reconciling DB status to CANCELLED.`);
                            await prisma.emailOutbox.updateMany({
                                where: { id: email.id, status: { not: "SENT" } },
                                data: { status: "CANCELLED" },
                            });
                        } else {
                            console.log(`[EmailDispatcher] Job ${jobId} is completed in BullMQ. Reconciling DB status to SENT.`);
                            const payload = email.payload as Partial<UnreadMessageReminderPayload> | null;
                            const nowDate = new Date();
                            await prisma.$transaction(async (tx) => {
                                await tx.emailOutbox.update({
                                    where: { id: email.id },
                                    data: {
                                        status: "SENT",
                                        sentAt: nowDate,
                                    },
                                });
                                if (payload?.conversationId && payload?.recipientId) {
                                    await tx.conversationParticipant.updateMany({
                                        where: {
                                            conversationId: payload.conversationId,
                                            userId: payload.recipientId,
                                        },
                                        data: {
                                            lastUnreadEmailSentAt: nowDate,
                                        },
                                    });
                                }
                            });
                        }
                    } else if (
                        email.type === "REPORT_ALERT" ||
                        email.type === "MODERATION_WARNING" ||
                        email.type === "LISTING_REMOVED" ||
                        email.type === "ACCOUNT_SUSPENSION"
                    ) {
                        console.log(`[EmailDispatcher] Job ${jobId} is completed in BullMQ. Reconciling DB status to SENT.`);
                        await prisma.emailOutbox.updateMany({
                            where: {
                                id: email.id,
                                status: { notIn: ["SENT", "CANCELLED"] },
                            },
                            data: {
                                status: "SENT",
                                sentAt: new Date(),
                            },
                        });
                    }
                } else {
                    // Job is active, waiting, or delayed; BullMQ is still managing it
                    console.log(`[EmailDispatcher] Job ${jobId} is currently in state '${state}'. Waiting...`);
                }
            } catch (jobError) {
                console.error(`[EmailDispatcher] Failed to reconcile email ${email.id}:`, jobError);
            }
        }
    } catch (error) {
        console.error("[EmailDispatcher] Stale email reconciliation encountered an error:", error);
    }
}

async function runDispatcherCycle() {
    if (isDispatching) return;

    isDispatching = true;

    try {
        await dispatchPendingEmails();

        tickCount++;
        if (tickCount % RECONCILIATION_INTERVAL_TICKS === 0) {
            await reconcileStaleDispatchedEmails();
        }
    } catch (error) {
        console.error("[EmailDispatcher] Dispatcher cycle error:", error);
    } finally {
        isDispatching = false;
    }
}

export function startEmailOutboxDispatcher() {
    if (dispatcherInterval) return;

    console.log("[EmailDispatcher] Starting email outbox dispatcher...");

    void runDispatcherCycle();

    dispatcherInterval = setInterval(() => {
        void runDispatcherCycle();
    }, POLL_INTERVAL);
}

export function stopEmailOutboxDispatcher() {
    if (dispatcherInterval) {
        clearInterval(dispatcherInterval);
        dispatcherInterval = null;
    }

    console.log("[EmailDispatcher] Stopped email outbox dispatcher.");
}