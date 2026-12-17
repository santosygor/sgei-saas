import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { authRouter } from "./modules/auth/auth.routes";
import { companiesRouter } from "./modules/companies/companies.routes";
import { usersRouter } from "./modules/users/users.routes";
import { rolesRouter } from "./modules/roles/roles.routes";
import { categoriesRouter } from "./modules/categories/categories.routes";
import { suppliersRouter } from "./modules/suppliers/suppliers.routes";
import { productsRouter } from "./modules/products/products.routes";
import { medicationsRouter } from "./modules/medications/medications.routes";
import { beveragesRouter } from "./modules/beverages/beverages.routes";
import { nfeRouter } from "./modules/nfe/nfe.routes";
import { batchesRouter } from "./modules/batches/batches.routes";
import { movementsRouter } from "./modules/movements/movements.routes";
import { approvalsRouter } from "./modules/approvals/approvals.routes";
import { inventoryRouter } from "./modules/inventory/inventory.routes";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes";

export function createApp() {
  const app = express();

  if (env.TRUST_PROXY) {
    app.set("trust proxy", 1);
  }

  const allowedOrigins = env.CORS_ORIGIN.split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "sgei-api", timestamp: new Date().toISOString() });
  });

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/companies", companiesRouter);
  app.use("/api/v1/users", usersRouter);
  app.use("/api/v1/roles", rolesRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/suppliers", suppliersRouter);
  app.use("/api/v1/products", productsRouter);
  app.use("/api/v1/medications", medicationsRouter);
  app.use("/api/v1/beverages", beveragesRouter);
  app.use("/api/v1/nfe", nfeRouter);
  app.use("/api/v1/batches", batchesRouter);
  app.use("/api/v1/movements", movementsRouter);
  app.use("/api/v1/approvals", approvalsRouter);
  app.use("/api/v1/inventory", inventoryRouter);
  app.use("/api/v1/dashboard", dashboardRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Rota não encontrada" } });
  });

  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
