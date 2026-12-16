import rateLimit from "express-rate-limit";

export function createAuthRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: options.message,
        },
      });
    },
  });
}

export const loginRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: "Muitas tentativas de login. Aguarde 15 minutos e tente novamente.",
});

export const registerCompanyRateLimiter = createAuthRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: "Limite de cadastros atingido. Tente novamente mais tarde.",
});

export const passwordResetRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Muitas solicitações de recuperação de senha. Aguarde alguns minutos.",
});
