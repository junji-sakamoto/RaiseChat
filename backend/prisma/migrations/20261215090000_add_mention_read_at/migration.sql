-- AlterTable
ALTER TABLE "Mention" ADD COLUMN "readAt" TIMESTAMPTZ(3);

-- 未読の表示を始める前のものは、すべて既読にする。過去の全投稿が、突然未読になるのを防ぐ
UPDATE "Mention" SET "readAt" = CURRENT_TIMESTAMP;
UPDATE "ChannelMember" SET "lastReadAt" = CURRENT_TIMESTAMP;

-- DropIndex
DROP INDEX "Mention_userId_idx";

-- CreateIndex
CREATE INDEX "Mention_userId_readAt_idx" ON "Mention"("userId", "readAt");
