-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "externalRef" TEXT;

-- CreateIndex
CREATE INDEX "StockMovement_companyId_externalRef_idx" ON "StockMovement"("companyId", "externalRef");
