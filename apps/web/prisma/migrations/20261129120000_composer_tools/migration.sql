-- Composer tools: web search, reasoning effort, attachments, and cost-weighted answers.
-- Every change is additive with a default, so the deployed app keeps working against
-- this schema before the new code ships. chargedUnits defaults to 1, which is exactly
-- what every existing answer was charged.

-- CreateEnum
CREATE TYPE "reasoning_effort" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- AlterTable
ALTER TABLE "usage_period" ADD COLUMN     "webSearches" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "turn" ADD COLUMN     "reasoningEffort" "reasoning_effort",
ADD COLUMN     "webSearch" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "model_response" ADD COLUMN     "chargedUnits" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "attachment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "turnId" TEXT,
    "name" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "attachment_storageKey_key" ON "attachment"("storageKey");

-- CreateIndex
CREATE INDEX "attachment_turnId_idx" ON "attachment"("turnId");

-- CreateIndex
CREATE INDEX "attachment_userId_createdAt_idx" ON "attachment"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "turn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

