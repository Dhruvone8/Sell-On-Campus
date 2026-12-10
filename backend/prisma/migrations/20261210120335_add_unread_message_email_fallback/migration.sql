-- AlterEnum
ALTER TYPE "EmailStatus" ADD VALUE 'CANCELLED';

-- AlterEnum
ALTER TYPE "EmailType" ADD VALUE 'UNREAD_MESSAGE_REMINDER';

-- AlterTable
ALTER TABLE "ConversationParticipant" ADD COLUMN     "lastUnreadEmailSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "EmailOutbox" ADD COLUMN     "dedupeKey" TEXT,
ADD COLUMN     "scheduledFor" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "EmailOutbox_status_scheduledFor_idx" ON "EmailOutbox"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "EmailOutbox_dedupeKey_status_idx" ON "EmailOutbox"("dedupeKey", "status");
