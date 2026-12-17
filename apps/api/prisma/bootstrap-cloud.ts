import "dotenv/config";
import { execSync } from "node:child_process";
import { prisma } from "../src/config/prisma";
import { syncAnvisaCmedFromUrl } from "../src/services/anvisa-cmed.service";
import { syncAmbevStarterPortfolio } from "../src/services/open-food-facts.service";

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log("[SGEI Bootstrap] DATABASE_URL ausente, ignorando bootstrap.");
    return;
  }

  console.log("[SGEI Bootstrap] Aplicando migrations no PostgreSQL...");
  execSync("npx prisma migrate deploy", { stdio: "inherit" });

  const demoCompany = await prisma.company.findUnique({
    where: { code: "farmacia-saude" },
    select: { id: true },
  });

  if (!demoCompany) {
    console.log("[SGEI Bootstrap] Populando empresas e dados de demonstração...");
    execSync("npm run db:seed", { stdio: "inherit" });
  } else {
    console.log("[SGEI Bootstrap] Dados de demonstração já existem.");
  }

  const medCount = await prisma.medicationCatalog.count();
  if (medCount === 0) {
    console.log("[SGEI Bootstrap] Sincronizando catálogo oficial ANVISA/CMED...");
    try {
      const res = await syncAnvisaCmedFromUrl();
      console.log(`[SGEI Bootstrap] ANVISA/CMED sincronizado: ${res.totalRows} itens.`);
    } catch (err) {
      console.warn("[SGEI Bootstrap] Aviso ao sincronizar ANVISA/CMED:", err);
    }
  } else {
    console.log(`[SGEI Bootstrap] Catálogo ANVISA/CMED já populado (${medCount} itens).`);
  }

  const bevCount = await prisma.beverageCatalog.count();
  if (bevCount === 0) {
    console.log("[SGEI Bootstrap] Sincronizando catálogo inicial de bebidas/Ambev...");
    try {
      const res = await syncAmbevStarterPortfolio();
      console.log(`[SGEI Bootstrap] Catálogo de bebidas sincronizado: ${res.totalInCatalog} itens.`);
    } catch (err) {
      console.warn("[SGEI Bootstrap] Aviso ao sincronizar bebidas:", err);
    }
  } else {
    console.log(`[SGEI Bootstrap] Catálogo de bebidas já populado (${bevCount} itens).`);
  }
}

main()
  .catch((err) => {
    console.error("[SGEI Bootstrap] Erro fatal:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
