import { env } from "../config/env";

export async function sendPasswordResetEmail(params: {
  to: string;
  userName: string;
  companyName: string;
  resetUrl: string;
}): Promise<void> {
  if (env.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to: [params.to],
        subject: `SGEI — Redefinição de senha (${params.companyName})`,
        html: `
          <p>Olá, <strong>${params.userName}</strong>.</p>
          <p>Recebemos uma solicitação para redefinir sua senha de acesso à empresa <strong>${params.companyName}</strong>.</p>
          <p><a href="${params.resetUrl}">Clique aqui para definir uma nova senha</a> (link válido por 30 minutos).</p>
          <p>Se você não solicitou essa alteração, ignore este e-mail.</p>
        `,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("[SGEI Mail] Falha ao enviar via Resend:", response.status, errText);
    }
    return;
  }

  if (env.NODE_ENV !== "test") {
    console.info(
      `[SGEI Mail Dev] Redefinição de senha para ${params.to} (${params.companyName}): ${params.resetUrl}`
    );
  }
}
