import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_ROLE_TEMPLATES } from "@sgei/shared";

const prisma = new PrismaClient();

async function seedCompany(params: {
  code: string;
  name: string;
  cnpj: string;
  segment: "PHARMACY" | "BEVERAGE_LOGISTICS" | "GENERAL";
  adminEmail: string;
}) {
  const existing = await prisma.company.findUnique({ where: { code: params.code } });
  if (existing) {
    if (existing.segment !== params.segment) {
      return prisma.company.update({
        where: { id: existing.id },
        data: { segment: params.segment },
      });
    }
    return existing;
  }

  const passwordHash = await bcrypt.hash("Senha@123", 10);

  const company = await prisma.company.create({
    data: {
      code: params.code,
      name: params.name,
      cnpj: params.cnpj,
      segment: params.segment,
    },
  });

  await prisma.companySettings.create({
    data: {
      companyId: company.id,
      expiryAlertDays: 30,
      inventoryDivergenceQtyLimit: 2,
      inventoryDivergencePctLimit: 2,
      inventoryApprovalMode: "HIERARCHICAL_APPROVAL",
      allowThirdCount: true,
    },
  });

  await prisma.movementRuleConfig.createMany({
    data: [
      { companyId: company.id, movementType: "INBOUND", approvalMode: "NONE", requireReason: false },
      { companyId: company.id, movementType: "OUTBOUND", approvalMode: "NONE", quantityThreshold: 50, alertThreshold: 30, requireReason: false },
      { companyId: company.id, movementType: "ADJUSTMENT_IN", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
      { companyId: company.id, movementType: "ADJUSTMENT_OUT", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
      { companyId: company.id, movementType: "DISCARD", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
      { companyId: company.id, movementType: "INVENTORY_ADJUSTMENT", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
    ],
  });

  const roleMap: Record<string, string> = {};
  for (const [roleName, tpl] of Object.entries(DEFAULT_ROLE_TEMPLATES)) {
    const role = await prisma.role.create({
      data: {
        companyId: company.id,
        name: roleName,
        description: tpl.description,
        isSystem: roleName === "Administrador",
        permissions: {
          create: tpl.permissions.map((p) => ({ permissionCode: p })),
        },
      },
    });
    roleMap[roleName] = role.id;
  }

  await prisma.user.create({
    data: {
      companyId: company.id,
      roleId: roleMap["Administrador"],
      name: "Administrador Principal",
      email: params.adminEmail,
      passwordHash,
      status: "ACTIVE",
      mustChangePassword: false,
    },
  });

  return company;
}

async function main() {
  const farmacia = await seedCompany({
    code: "farmacia-saude",
    name: "Farmácia Saúde Viva Ltda",
    cnpj: "12.345.678/0001-90",
    segment: "PHARMACY",
    adminEmail: "admin@saude.com",
  });

  await seedCompany({
    code: "distribuidora-alpha",
    name: "Distribuidora Alpha S.A.",
    cnpj: "98.765.432/0001-10",
    segment: "BEVERAGE_LOGISTICS",
    adminEmail: "admin@alpha.com",
  });

  const existingProducts = await prisma.product.count({ where: { companyId: farmacia.id } });
  if (existingProducts > 0) {
    await prisma.product.updateMany({
      where: { companyId: farmacia.id, sku: "MED-001", barcode: null },
      data: { barcode: "7891234567890" },
    });
    await prisma.product.updateMany({
      where: { companyId: farmacia.id, sku: "HIG-010", barcode: null },
      data: { barcode: "7899876543210" },
    });
  }
  if (existingProducts === 0) {
    const passwordHash = await bcrypt.hash("Senha@123", 10);
    const roles = await prisma.role.findMany({ where: { companyId: farmacia.id } });
    const managerRole = roles.find((r) => r.name === "Gerente")!;
    const opRole = roles.find((r) => r.name === "Operacional")!;

    const admin = await prisma.user.findFirstOrThrow({
      where: { companyId: farmacia.id, email: "admin@saude.com" },
    });

    await prisma.user.createMany({
      data: [
        {
          companyId: farmacia.id,
          roleId: managerRole.id,
          name: "Carla Mendes (Gerente)",
          email: "gerente@saude.com",
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: false,
        },
        {
          companyId: farmacia.id,
          roleId: opRole.id,
          name: "Lucas Oliveira (Operador)",
          email: "operador@saude.com",
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: false,
        },
      ],
    });

    const catMed = await prisma.category.create({
      data: { companyId: farmacia.id, name: "Medicamentos", description: "Fármacos com controle de lote e validade" },
    });
    const catHig = await prisma.category.create({
      data: { companyId: farmacia.id, name: "Higiene e Cuidados", description: "Itens gerais sem exigência obrigatória de lote" },
    });

    const supplier = await prisma.supplier.create({
      data: {
        companyId: farmacia.id,
        name: "Distribuidora MedSul",
        document: "44.555.666/0001-22",
        email: "vendas@medsul.com.br",
        phone: "(11) 4002-8922",
      },
    });

    const dipirona = await prisma.product.create({
      data: {
        companyId: farmacia.id,
        categoryId: catMed.id,
        sku: "MED-001",
        barcode: "7891234567890",
        name: "Dipirona Sódica 500mg",
        description: "Comprimidos avulsos ou caixa fechada",
        mainUnit: "COMP",
        minStock: 100,
        currentStock: 170,
        costPrice: 0.45,
        requiresBatch: true,
        requiresExpiry: true,
      },
    });

    await prisma.productUnitConversion.create({
      data: {
        companyId: farmacia.id,
        productId: dipirona.id,
        unitCode: "CX10",
        unitName: "Caixa com 10 comprimidos",
        factorToMain: 10,
      },
    });

    const now = new Date();
    const in15Days = new Date(now.getTime() + 15 * 86400000);
    const in180Days = new Date(now.getTime() + 180 * 86400000);
    const expired10Days = new Date(now.getTime() - 10 * 86400000);

    const b1 = await prisma.batch.create({
      data: {
        companyId: farmacia.id,
        productId: dipirona.id,
        batchNumber: "LOTE-2026-A",
        expiryDate: in15Days,
        quantity: 50,
        status: "ACTIVE",
      },
    });

    await prisma.batch.create({
      data: {
        companyId: farmacia.id,
        productId: dipirona.id,
        batchNumber: "LOTE-2027-B",
        expiryDate: in180Days,
        quantity: 100,
        status: "ACTIVE",
      },
    });

    await prisma.batch.create({
      data: {
        companyId: farmacia.id,
        productId: dipirona.id,
        batchNumber: "LOTE-VENC-01",
        expiryDate: expired10Days,
        quantity: 20,
        status: "EXPIRED",
      },
    });

    await prisma.stockMovement.create({
      data: {
        companyId: farmacia.id,
        productId: dipirona.id,
        supplierId: supplier.id,
        batchId: b1.id,
        type: "INBOUND",
        status: "CONFIRMED",
        originalUnit: "CX10",
        originalQuantity: 5,
        conversionFactorUsed: 10,
        quantityMain: 50,
        unitCost: 0.45,
        requestedById: admin.id,
        confirmedById: admin.id,
        confirmedAt: now,
      },
    });

    await prisma.product.create({
      data: {
        companyId: farmacia.id,
        categoryId: catHig.id,
        sku: "HIG-010",
        barcode: "7899876543210",
        name: "Álcool Gel 70% 500ml",
        mainUnit: "UN",
        minStock: 30,
        currentStock: 18,
        costPrice: 8.9,
        requiresBatch: false,
        requiresExpiry: false,
      },
    });
  }

  console.log("Seed SGEI concluído com sucesso!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
