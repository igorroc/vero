-- CreateEnum
CREATE TYPE "InvestmentMovementKind" AS ENUM ('CONTRIBUTION', 'WITHDRAWAL', 'YIELD');

-- AlterTable
ALTER TABLE "InvestmentPlan" ADD COLUMN     "startingBalance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "targetAmount" INTEGER,
ADD COLUMN     "targetDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "InvestmentMovement" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "kind" "InvestmentMovementKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvestmentMovement_eventId_key" ON "InvestmentMovement"("eventId");

-- CreateIndex
CREATE INDEX "InvestmentMovement_planId_kind_idx" ON "InvestmentMovement"("planId", "kind");

-- AddForeignKey
ALTER TABLE "InvestmentMovement" ADD CONSTRAINT "InvestmentMovement_planId_fkey" FOREIGN KEY ("planId") REFERENCES "InvestmentPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentMovement" ADD CONSTRAINT "InvestmentMovement_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
