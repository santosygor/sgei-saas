-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "attributes" JSONB;

-- CreateTable
CREATE TABLE "MedicationCatalog" (
    "id" TEXT NOT NULL,
    "ggremCode" TEXT NOT NULL,
    "registroAnvisa" TEXT NOT NULL,
    "ean1" TEXT,
    "ean2" TEXT,
    "ean3" TEXT,
    "substance" TEXT NOT NULL,
    "laboratory" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "presentation" TEXT NOT NULL,
    "therapeuticClass" TEXT,
    "productType" TEXT,
    "pf18" DECIMAL(14,4),
    "pmc18" DECIMAL(14,4),
    "tarja" TEXT,
    "hospitalRestriction" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MedicationCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MedicationSyncLog" (
    "id" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "totalRows" INTEGER NOT NULL,
    "syncedById" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MedicationSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MedicationCatalog_ggremCode_key" ON "MedicationCatalog"("ggremCode");

-- CreateIndex
CREATE INDEX "MedicationCatalog_ean1_idx" ON "MedicationCatalog"("ean1");

-- CreateIndex
CREATE INDEX "MedicationCatalog_ean2_idx" ON "MedicationCatalog"("ean2");

-- CreateIndex
CREATE INDEX "MedicationCatalog_ean3_idx" ON "MedicationCatalog"("ean3");

-- CreateIndex
CREATE INDEX "MedicationCatalog_productName_idx" ON "MedicationCatalog"("productName");

-- CreateIndex
CREATE INDEX "MedicationCatalog_substance_idx" ON "MedicationCatalog"("substance");

-- CreateIndex
CREATE INDEX "MedicationCatalog_registroAnvisa_idx" ON "MedicationCatalog"("registroAnvisa");
