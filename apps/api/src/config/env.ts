import "dotenv/config";

export const env = {
  PORT: Number(process.env.PORT ?? 3001),
  JWT_SECRET: process.env.JWT_SECRET ?? "sgei-dev-secret-change-in-production-32chars",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? "8h",
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  APP_URL: process.env.APP_URL ?? "http://localhost:3000",
  NODE_ENV: process.env.NODE_ENV ?? "development",
  RESEND_API_KEY: process.env.RESEND_API_KEY ?? "",
  MAIL_FROM: process.env.MAIL_FROM ?? "SGEI <no-reply@sgei.local>",
};
