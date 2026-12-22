-- Missing B-tree indexes for frequent query paths and FK lookups (DB-003)
CREATE INDEX "Listing_sellerId_idx" ON "Listing"("sellerId");
CREATE INDEX "Listing_categoryId_idx" ON "Listing"("categoryId");
CREATE INDEX "Listing_price_idx" ON "Listing"("price");

CREATE INDEX "Conversation_buyerId_idx" ON "Conversation"("buyerId");
CREATE INDEX "Conversation_sellerId_idx" ON "Conversation"("sellerId");
CREATE INDEX "Conversation_listingId_idx" ON "Conversation"("listingId");

CREATE INDEX "ListingImage_listingId_idx" ON "ListingImage"("listingId");

CREATE INDEX "Verification_expiresAt_idx" ON "Verification"("expiresAt");

CREATE INDEX "Report_listingId_idx" ON "Report"("listingId");

-- Partial unique indexes to eliminate duplicate race conditions (CON-002)
-- Note: Ensure any pre-existing duplicate rows are cleaned up before running in production.
CREATE UNIQUE INDEX "Report_pending_listing_unique_idx"
  ON "Report"("reporterId", "listingId")
  WHERE "status" = 'PENDING' AND "listingId" IS NOT NULL;

CREATE UNIQUE INDEX "Report_pending_user_unique_idx"
  ON "Report"("reporterId", "reportedUserId")
  WHERE "status" = 'PENDING' AND "listingId" IS NULL AND "reportedUserId" IS NOT NULL;

CREATE UNIQUE INDEX "EmailOutbox_active_unread_reminder_unique_idx"
  ON "EmailOutbox"("dedupeKey")
  WHERE "type" = 'UNREAD_MESSAGE_REMINDER' AND "status" IN ('PENDING', 'DISPATCHED') AND "dedupeKey" IS NOT NULL;
