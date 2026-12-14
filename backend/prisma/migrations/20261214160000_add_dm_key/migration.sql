-- AlterTable
ALTER TABLE "Channel" ADD COLUMN     "dmKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Channel_workspaceId_dmKey_key" ON "Channel"("workspaceId", "dmKey");
