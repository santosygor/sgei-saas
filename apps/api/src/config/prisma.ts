import { PrismaClient } from "@prisma/client";

const runtimeDatabaseUrl = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;

export const prisma = new PrismaClient(
  runtimeDatabaseUrl
    ? { datasources: { db: { url: runtimeDatabaseUrl } } }
    : undefined
);
