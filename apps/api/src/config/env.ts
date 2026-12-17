import "dotenv/config";

type CookieSameSite = "lax" | "strict" | "none";

const NODE_ENV = process.env.NODE_ENV ?? "development";

function resolveJwtSecret(): string {
  const raw = process.env.JWT_SECRET?.trim();
  const devFallback = "sgei-dev-secret-change-in-production-32chars";

  if (NODE_ENV === "production") {
    if (
      !raw ||
      raw.length < 32 ||
      raw.startsWith("sgei-dev-secret") ||
      raw.startsWith("troque-esta-chave")
    ) {
      throw new Error(
        "[SGEI Config] JWT_SECRET inválido em produção: defina uma chave forte com pelo menos 32 caracteres."
      );
    }
    return raw;
  }

  return raw || devFallback;
}

function resolveCookieSameSite(): CookieSameSite {
  const raw = process.env.COOKIE_SAME_SITE?.trim().toLowerCase();
  if (raw === "none" || raw === "strict" || raw === "lax") {
    return raw;
  }
  return "lax";
}

function resolveCookieSecure(sameSite: CookieSameSite): boolean {
  const raw = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (raw === "true") return true;
  if (raw === "false" && sameSite !== "none") return false;
  // Browsers rejeitam SameSite=None sem Secure=true
  return sameSite === "none" || NODE_ENV === "production";
}

function resolveTrustProxy(): boolean {
  const raw = process.env.TRUST_PROXY?.trim().toLowerCase();
  if (raw === "true") return true;
  if (raw === "false") return false;
  return NODE_ENV === "production";
}

const COOKIE_SAME_SITE = resolveCookieSameSite();

export const env = {
  PORT: Number(process.env.PORT ?? 3001),
  JWT_SECRET: resolveJwtSecret(),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? "8h",
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  APP_URL: (process.env.APP_URL ?? "http://localhost:3000").trim().replace(/\/+$/, ""),
  NODE_ENV,
  TRUST_PROXY: resolveTrustProxy(),
  COOKIE_SAME_SITE,
  COOKIE_SECURE: resolveCookieSecure(COOKIE_SAME_SITE),
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN?.trim() || undefined,
  RESEND_API_KEY: process.env.RESEND_API_KEY ?? "",
  MAIL_FROM: process.env.MAIL_FROM ?? "SGEI <no-reply@sgei.local>",
};
