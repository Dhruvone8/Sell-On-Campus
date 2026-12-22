-- Add persistent Report.targetType discriminator so deleting a reported listing
-- (onDelete: SetNull on listingId) never collides with the pending user-report unique index.
CREATE TYPE "ReportTargetType" AS ENUM ('LISTING', 'USER');

ALTER TABLE "Report" ADD COLUMN "targetType" "ReportTargetType";

UPDATE "Report"
SET "targetType" = CASE
    WHEN "listingId" IS NOT NULL THEN 'LISTING'::"ReportTargetType"
    ELSE 'USER'::"ReportTargetType"
END;

ALTER TABLE "Report" ALTER COLUMN "targetType" SET NOT NULL;

DROP INDEX IF EXISTS "Report_pending_user_unique_idx";

CREATE UNIQUE INDEX "Report_pending_user_unique_idx"
  ON "Report"("reporterId", "reportedUserId")
  WHERE "status" = 'PENDING' AND "targetType" = 'USER' AND "reportedUserId" IS NOT NULL;
