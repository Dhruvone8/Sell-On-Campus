import "dotenv/config";
import { Worker, Job } from "bullmq";
import connection from "../lib/queue/connection.js";
import { prisma } from "../lib/prisma.js";
import {
    sendUnreadMessageReminderEmail,
    sendWelcomeEmail,
    UNREAD_REMINDER_COOLDOWN_MS,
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

const emailWorker = new Worker<EmailJobData, EmailJobResult>(
    "email-queue",
    async (job: Job<EmailJobData>) => {
        console.log(`[EmailWorker] Processing Job: ${job.id}`);

        const outbox = await prisma.emailOutbox.findUnique({
            where: { id: job.data.outboxId },
        });

        if (!outbox) {
            throw new Error(`Email outbox record not found: ${job.data.outboxId}`);
        }

        if (outbox.status === "SENT" || outbox.status === "CANCELLED") {
            return { outcome: outbox.status.toLowerCase() as "sent" | "cancelled" };
        }

        if (outbox.type === "WELCOME_EMAIL") {
            const payload = outbox.payload as { email: string; name: string };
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

        throw new Error(`Unsupported email type: ${outbox.type}`);
    },
    {
        connection,
        concurrency: 5,
    }
);

emailWorker.on("completed", (job) => {
    console.log(`[EmailWorker] Job ${job.id} completed`);
});

emailWorker.on("failed", async (job, error) => {
    try {
        console.error(`[EmailWorker] Job: ${job?.id} failed:`, error.message);

        if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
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

console.log("[EmailWorker] Email worker is running...");

export async function closeEmailWorker() {
    console.log("[EmailWorker] Closing worker...");

    await emailWorker.close();

    console.log("[EmailWorker] Worker closed.");
}