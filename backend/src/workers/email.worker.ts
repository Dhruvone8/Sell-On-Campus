import "dotenv/config";
import { pathToFileURL } from "node:url";
import { Worker, Job, UnrecoverableError } from "bullmq";
import { workerConnection, connectWorkerConnection, closeQueueConnections } from "../lib/queue/connection.js";
import { prisma } from "../lib/prisma.js";
import {
    EmailDeliveryError,
    sendAccountSuspensionEmail,
    sendListingRemovalEmail,
    sendNewReportAlertEmail,
    sendUnreadMessageReminderEmail,
    sendWarningEmail,
    sendWelcomeEmail,
    UNREAD_REMINDER_COOLDOWN_MS,
    type AccountSuspensionEmailPayload,
    type ListingRemovalEmailPayload,
    type ModerationWarningEmailPayload,
    type ReportAlertEmailPayload,
    type UnreadMessageReminderPayload,
    type UnreadReminderSendAttempt,
} from "../services/email/email.service.js";

interface EmailJobData {
    outboxId: string;
}

interface EmailJobResult {
    outcome: "sent" | "cancelled";
}

async function processUnreadMessageReminder(
    outboxId: string,
    payload: Partial<UnreadMessageReminderPayload> | null
): Promise<EmailJobResult> {
    if (!payload?.conversationId || !payload?.recipientId) {
        await prisma.emailOutbox.updateMany({
            where: { id: outboxId, status: { not: "SENT" } },
            data: { status: "CANCELLED" },
        });
        return { outcome: "cancelled" };
    }

    const { conversationId, recipientId } = payload;

    // If an immutable send snapshot already exists from a prior attempt, replay it directly
    // (fixes Resend 409 idempotency mismatches and recovers SENT + cooldown if DB write failed)
    let sendAttempt: UnreadReminderSendAttempt | undefined = payload.sendAttempt;

    if (!sendAttempt) {
        const decision = await prisma.$transaction(async (tx) => {
            // Serialize with createMessage and markConversationRead so unread count & cancellation are atomic
            await tx.$executeRaw`SELECT 1 FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`;

            const conversation = await tx.conversation.findUnique({
                where: { id: conversationId },
                select: {
                    id: true,
                    buyerId: true,
                    sellerId: true,
                    listing: { select: { title: true } },
                    buyer: { select: { id: true, name: true, email: true, status: true } },
                    seller: { select: { id: true, name: true, email: true, status: true } },
                    participants: {
                        where: { userId: recipientId },
                        select: { id: true, lastReadSequence: true, lastUnreadEmailSentAt: true },
                    },
                },
            });

            const isBuyer = conversation?.buyerId === recipientId;
            const isSeller = conversation?.sellerId === recipientId;
            const participant = conversation?.participants[0];

            const cancel = async () => {
                await tx.emailOutbox.updateMany({
                    where: { id: outboxId, status: { not: "SENT" } },
                    data: { status: "CANCELLED" },
                });
                return { status: "cancelled" as const };
            };

            if (!conversation || (!isBuyer && !isSeller) || !participant) {
                return cancel();
            }

            const recipient = isBuyer ? conversation.buyer : conversation.seller;
            const sender = isBuyer ? conversation.seller : conversation.buyer;
            const cooldownCutoff = new Date(Date.now() - UNREAD_REMINDER_COOLDOWN_MS);

            if (
                recipient.status !== "ACTIVE" ||
                (participant.lastUnreadEmailSentAt && participant.lastUnreadEmailSentAt > cooldownCutoff)
            ) {
                return cancel();
            }

            const [pushCount, unreadCount] = await Promise.all([
                tx.pushSubscription.count({ where: { userId: recipient.id } }),
                tx.message.count({
                    where: {
                        conversationId: conversation.id,
                        senderId: sender.id,
                        sequence: { gt: participant.lastReadSequence },
                    },
                }),
            ]);

            if (pushCount > 0 || unreadCount === 0) {
                return cancel();
            }

            const snapshot: UnreadReminderSendAttempt = {
                email: recipient.email,
                recipientName: recipient.name,
                senderName: sender.name,
                listingTitle: conversation.listing.title,
                unreadCount,
            };

            await tx.emailOutbox.update({
                where: { id: outboxId },
                data: {
                    payload: {
                        conversationId,
                        recipientId,
                        sendAttempt: snapshot,
                    },
                },
            });

            return { status: "ready" as const, snapshot };
        });

        if (decision.status === "cancelled") {
            return { outcome: "cancelled" };
        }

        sendAttempt = decision.snapshot;
    }

    await sendUnreadMessageReminderEmail({
        ...sendAttempt,
        conversationId,
        idempotencyKey: `unread-reminder-${outboxId}`,
    });

    const sentAt = new Date();
    await prisma.$transaction([
        prisma.emailOutbox.update({
            where: { id: outboxId },
            data: { status: "SENT", sentAt, attempts: { increment: 1 }, lastError: null },
        }),
        prisma.conversationParticipant.updateMany({
            where: { conversationId, userId: recipientId },
            data: { lastUnreadEmailSentAt: sentAt },
        }),
    ]);

    console.log(`[EmailWorker] Unread message reminder sent: ${outboxId}`);
    return { outcome: "sent" };
}

let emailWorker: Worker<EmailJobData, EmailJobResult> | null = null;

async function markOutboxSent(outboxId: string): Promise<EmailJobResult> {
    await prisma.emailOutbox.update({
        where: { id: outboxId },
        data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 }, lastError: null },
    });
    return { outcome: "sent" };
}

async function runWithPermanentErrorHandling(fn: () => Promise<EmailJobResult>): Promise<EmailJobResult> {
    try {
        return await fn();
    } catch (error) {
        if (error instanceof EmailDeliveryError && error.isPermanent) {
            throw new UnrecoverableError(error.message);
        }
        throw error;
    }
}

export async function startEmailWorker(): Promise<Worker<EmailJobData, EmailJobResult>> {
    if (emailWorker) {
        return emailWorker;
    }

    // Do not block worker creation on initial connect failure; ioredis auto-retries via redisRetryStrategy
    void connectWorkerConnection().catch((error) => {
        console.warn("[EmailWorker] Initial Redis connect failed (will auto-retry):", error.message || error);
    });

    emailWorker = new Worker<EmailJobData, EmailJobResult>(
        "email-queue",
        async (job: Job<EmailJobData>) => {
            console.log(`[EmailWorker] Processing Job: ${job.id}`);

            const outbox = await prisma.emailOutbox.findUnique({
                where: { id: job.data.outboxId },
            });

            if (!outbox) {
                throw new UnrecoverableError(`Email outbox record not found: ${job.data.outboxId}`);
            }

            if (outbox.status === "SENT" || outbox.status === "CANCELLED") {
                return { outcome: outbox.status.toLowerCase() as "sent" | "cancelled" };
            }

            return runWithPermanentErrorHandling(async () => {
                if (outbox.type === "WELCOME_EMAIL") {
                    const payload = outbox.payload as Partial<{ email: string; name: string }> | null;
                    if (!payload?.email || !payload?.name) {
                        throw new UnrecoverableError(`Malformed WELCOME_EMAIL payload for outbox ${outbox.id}`);
                    }
                    await sendWelcomeEmail(payload.email, payload.name, `welcome-email-${outbox.id}`);

                    await prisma.$transaction([
                        prisma.emailOutbox.update({
                            where: { id: outbox.id },
                            data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 }, lastError: null },
                        }),
                        prisma.user.update({
                            where: { id: outbox.userId },
                            data: { welcomeEmailSentAt: new Date() },
                        }),
                    ]);

                    console.log(`[EmailWorker] Welcome email sent: ${outbox.id}`);
                    return { outcome: "sent" };
                }

                if (outbox.type === "UNREAD_MESSAGE_REMINDER") {
                    return processUnreadMessageReminder(
                        outbox.id,
                        outbox.payload as Partial<UnreadMessageReminderPayload> | null
                    );
                }

                if (outbox.type === "REPORT_ALERT") {
                    const payload = outbox.payload as Partial<ReportAlertEmailPayload> | null;
                    if (
                        !payload?.to ||
                        !payload?.reason ||
                        !payload?.targetTitle ||
                        (payload?.targetType !== "listing" && payload?.targetType !== "user") ||
                        !payload?.reporterName ||
                        !payload?.reporterEmail
                    ) {
                        throw new UnrecoverableError(`Malformed REPORT_ALERT payload for outbox ${outbox.id}`);
                    }
                    await sendNewReportAlertEmail(
                        payload.to,
                        {
                            reason: payload.reason,
                            description: payload.description,
                            targetTitle: payload.targetTitle,
                            targetType: payload.targetType,
                            sellerName: payload.sellerName,
                            sellerEmail: payload.sellerEmail,
                            reporterName: payload.reporterName,
                            reporterEmail: payload.reporterEmail,
                        },
                        `report-alert-${outbox.id}`
                    );
                    console.log(`[EmailWorker] Report alert email sent: ${outbox.id}`);
                    return markOutboxSent(outbox.id);
                }

                if (outbox.type === "MODERATION_WARNING") {
                    const payload = outbox.payload as Partial<ModerationWarningEmailPayload> | null;
                    if (!payload?.to || !payload?.reason) {
                        throw new UnrecoverableError(`Malformed MODERATION_WARNING payload for outbox ${outbox.id}`);
                    }
                    await sendWarningEmail(payload.to, payload.reason, payload.notes, `moderation-warning-${outbox.id}`);
                    console.log(`[EmailWorker] Moderation warning email sent: ${outbox.id}`);
                    return markOutboxSent(outbox.id);
                }

                if (outbox.type === "LISTING_REMOVED") {
                    const payload = outbox.payload as Partial<ListingRemovalEmailPayload> | null;
                    if (!payload?.to || !payload?.listingTitle || !payload?.reason) {
                        throw new UnrecoverableError(`Malformed LISTING_REMOVED payload for outbox ${outbox.id}`);
                    }
                    await sendListingRemovalEmail(
                        payload.to,
                        payload.listingTitle,
                        payload.reason,
                        payload.notes,
                        `listing-removed-${outbox.id}`
                    );
                    console.log(`[EmailWorker] Listing removal email sent: ${outbox.id}`);
                    return markOutboxSent(outbox.id);
                }

                if (outbox.type === "ACCOUNT_SUSPENSION") {
                    const payload = outbox.payload as Partial<AccountSuspensionEmailPayload> | null;
                    if (
                        !payload?.to ||
                        (payload?.action !== "USER_SUSPENDED" && payload?.action !== "USER_BANNED") ||
                        !payload?.reason
                    ) {
                        throw new UnrecoverableError(`Malformed ACCOUNT_SUSPENSION payload for outbox ${outbox.id}`);
                    }
                    await sendAccountSuspensionEmail(
                        payload.to,
                        payload.action,
                        payload.reason,
                        payload.notes,
                        `account-suspension-${outbox.id}`
                    );
                    console.log(`[EmailWorker] Account suspension email sent: ${outbox.id}`);
                    return markOutboxSent(outbox.id);
                }

                throw new UnrecoverableError(`Unsupported email type: ${String(outbox.type)}`);
            });
        },
        {
            connection: workerConnection,
            concurrency: 5,
            settings: {
                backoffStrategy: (attemptsMade: number, type?: string) => {
                    if (type === "exponential-jitter") {
                        const base = Math.min(2000 * 2 ** Math.max(attemptsMade - 1, 0), 30_000);
                        const jitter = Math.floor(Math.random() * 1000);
                        return base + jitter;
                    }
                    return 2000;
                },
            },
        }
    );

    emailWorker.on("completed", (job) => {
        console.log(`[EmailWorker] Job ${job.id} completed`);
    });

    emailWorker.on("failed", async (job, error) => {
        try {
            console.error(`[EmailWorker] Job: ${job?.id} failed:`, error.message);

            if (
                job &&
                (error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1))
            ) {
                await prisma.emailOutbox.updateMany({
                    where: {
                        id: job.data.outboxId,
                        status: { notIn: ["SENT", "CANCELLED"] },
                    },
                    data: {
                        status: "FAILED",
                        attempts: job.attemptsMade,
                        lastError: error.message,
                    },
                });
                console.log(`[EmailWorker] Outbox record ${job.data.outboxId} marked as FAILED.`);
            }
        } catch (dbError) {
            console.error(
                `[EmailWorker] Failed to update outbox record ${job?.data?.outboxId} status to FAILED (PostgreSQL may be unreachable):`,
                dbError
            );
        }
    });

    emailWorker.on("error", (error) => {
        console.error("[EmailWorker] Worker error:", error.message || error);
    });

    console.log("[EmailWorker] Email worker is running...");
    return emailWorker;
}

export async function closeEmailWorker() {
    if (!emailWorker) {
        return;
    }

    console.log("[EmailWorker] Closing worker...");
    const workerToClose = emailWorker;
    emailWorker = null;

    await workerToClose.close();
    console.log("[EmailWorker] Worker closed.");
}

// Allow standalone execution via `npm run dev:worker` without auto-starting on import
const isMainModule =
    Boolean(process.argv[1]) &&
    import.meta.url === pathToFileURL(process.argv[1]!).href;

if (isMainModule) {
    void startEmailWorker()
        .then(() => {
            const shutdownStandalone = async (signal: string) => {
                console.log(`[EmailWorker] ${signal} received. Shutting down...`);
                await closeEmailWorker();
                await closeQueueConnections();
                await prisma.$disconnect();
                process.exit(0);
            };

            process.on("SIGTERM", () => void shutdownStandalone("SIGTERM"));
            process.on("SIGINT", () => void shutdownStandalone("SIGINT"));
        })
        .catch((error) => {
            console.error("[EmailWorker] Fatal startup error:", error);
            process.exit(1);
        });
}