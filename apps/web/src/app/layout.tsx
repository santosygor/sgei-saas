import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "SGEI — Sistema Web de Gestão de Estoque e Inventário",
  description: "Plataforma SaaS multiempresa para controle de estoque, lotes, validade FEFO e inventário físico.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
