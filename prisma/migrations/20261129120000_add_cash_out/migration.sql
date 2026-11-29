-- AlterTable
ALTER TABLE "JournalEntry" ADD COLUMN "cashOutId" TEXT;

-- CreateTable
CREATE TABLE "CashOut" (
    "id" TEXT NOT NULL,
    "fromWalletId" TEXT NOT NULL,
    "toWalletId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "feeMinor" BIGINT NOT NULL DEFAULT 0,
    "note" TEXT,
    "status" "TransferStatus" NOT NULL DEFAULT 'pending',
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CashOut_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_cashOutId_key" ON "JournalEntry"("cashOutId");

-- CreateIndex
CREATE INDEX "CashOut_toWalletId_idx" ON "CashOut"("toWalletId");

-- CreateIndex
CREATE INDEX "CashOut_createdAt_idx" ON "CashOut"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CashOut_fromWalletId_idempotencyKey_key" ON "CashOut"("fromWalletId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_cashOutId_fkey" FOREIGN KEY ("cashOutId") REFERENCES "CashOut"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashOut" ADD CONSTRAINT "CashOut_fromWalletId_fkey" FOREIGN KEY ("fromWalletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashOut" ADD CONSTRAINT "CashOut_toWalletId_fkey" FOREIGN KEY ("toWalletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
