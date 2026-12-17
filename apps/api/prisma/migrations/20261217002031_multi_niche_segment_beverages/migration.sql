-- CreateEnum
CREATE TYPE "CompanySegment" AS ENUM ('PHARMACY', 'BEVERAGE_LOGISTICS', 'GENERAL');

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "segment" "CompanySegment" NOT NULL DEFAULT 'GENERAL';

-- CreateTable
CREATE TABLE "BeverageCatalog" (
    "id" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "brand" TEXT,
    "quantityText" TEXT,
    "category" TEXT,
    "imageUrl" TEXT,
    "source" TEXT NOT NULL DEFAULT 'OPEN_FOOD_FACTS',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BeverageCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BeverageCatalog_barcode_key" ON "BeverageCatalog"("barcode");

-- CreateIndex
CREATE INDEX "BeverageCatalog_productName_idx" ON "BeverageCatalog"("productName");

-- CreateIndex
CREATE INDEX "BeverageCatalog_brand_idx" ON "BeverageCatalog"("brand");
