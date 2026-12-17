"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, KeyRound, ShieldCheck, CheckCircle2, Mail } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth, AuthUser } from "@/lib/auth-context";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [companyCode, setCompanyCode] = useState("farmacia-saude");
  const [email, setEmail] = useState("admin@saude.com");
  const [password, setPassword] = useState("Senha@123");

  const [regCompanyName, setRegCompanyName] = useState("");
  const [regCompanyCode, setRegCompanyCode] = useState("");
  const [regCnpj, setRegCnpj] = useState("");
  const [regSegment, setRegSegment] = useState<"PHARMACY" | "BEVERAGE_LOGISTICS" | "GENERAL">("PHARMACY");
  const [regAdminName, setRegAdminName] = useState("");
  const [regAdminEmail, setRegAdminEmail] = useState("");
  const [regAdminPassword, setRegAdminPassword] = useState("");

  const { setSession } = useAuth();
  const router = useRouter();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ companyCode, email, password }),
      });
      setSession(res.user);
      if (res.user.mustChangePassword) {
        router.push("/first-access");
      } else {
        router.push("/inicio");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Falha ao autenticar");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>("/auth/register-company", {
        method: "POST",
        body: JSON.stringify({
          companyName: regCompanyName,
          companyCode: regCompanyCode,
          cnpj: regCnpj || null,
          segment: regSegment,
          adminName: regAdminName,
          adminEmail: regAdminEmail,
          adminPassword: regAdminPassword,
        }),
      });
      setSession(res.user);
      router.push("/inicio");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Falha ao cadastrar empresa");
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(demoEmail: string, code = "farmacia-saude") {
    setMode("login");
    setCompanyCode(code);
    setEmail(demoEmail);
    setPassword("Senha@123");
    setError(null);
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-emerald-50 via-slate-50 to-sky-50/60 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-5 rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-slate-200/50 overflow-hidden">
        {/* Coluna Institucional Clínica */}
        <div className="lg:col-span-2 bg-gradient-to-br from-emerald-700 via-teal-700 to-emerald-800 p-8 text-white flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 rounded-2xl bg-white/10 px-3.5 py-2 backdrop-blur-xs">
              <ShieldCheck className="h-6 w-6 text-emerald-200" />
              <span className="text-sm font-bold tracking-tight">SGEI Cloud SaaS</span>
            </div>

            <h1 className="mt-8 text-2xl font-bold leading-snug">
              Gestão de Estoque, Lotes e Inventário com Precisão Clínica.
            </h1>
            <p className="mt-3 text-sm text-emerald-100/90 leading-relaxed">
              Controle multiempresa com rastreabilidade completa, seleção FEFO automática,
              aprovações hierárquicas e balanço inteligente.
            </p>

            <ul className="mt-8 space-y-3 text-xs text-emerald-50">
              {[
                "Isolamento multiempresa garantido no servidor",
                "FEFO automático e bloqueio de lotes vencidos",
                "Conversão de unidades com histórico imutável",
                "Contagem cega e até 3ª contagem no inventário",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-10 rounded-2xl bg-white/10 p-4 backdrop-blur-xs border border-white/10">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
              Acesso Rápido (Demo Seed)
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => fillDemo("admin@saude.com")}
                className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25 transition"
              >
                Admin
              </button>
              <button
                type="button"
                onClick={() => fillDemo("gerente@saude.com")}
                className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25 transition"
              >
                Gerente
              </button>
              <button
                type="button"
                onClick={() => fillDemo("operador@saude.com")}
                className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25 transition"
              >
                Operador
              </button>
              <button
                type="button"
                onClick={() => fillDemo("admin@alpha.com", "distribuidora-alpha")}
                className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25 transition"
              >
                Empresa Alpha
              </button>
            </div>
          </div>
        </div>

        {/* Coluna Formulário */}
        <div className="lg:col-span-3 p-6 sm:p-10 flex flex-col justify-center">
          <div className="mb-6 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Entrar na Empresa
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cadastrar Empresa
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Identificador da Empresa
                </label>
                <div className="relative mt-1.5">
                  <Building2 className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={companyCode}
                    onChange={(e) => setCompanyCode(e.target.value)}
                    placeholder="ex: farmacia-saude"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm font-mono focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  E-mail Corporativo
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@empresa.com"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Senha
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Esqueci minha senha
                  </Link>
                </div>
                <div className="relative mt-1.5">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {submitting ? "Autenticando..." : "Acessar Plataforma"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Nome da Empresa</label>
                <input
                  type="text"
                  required
                  value={regCompanyName}
                  onChange={(e) => setRegCompanyName(e.target.value)}
                  placeholder="Farmácia Central Ltda"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Segmento / Ramo</label>
                  <select
                    value={regSegment}
                    onChange={(e) => setRegSegment(e.target.value as any)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="PHARMACY">Farmácia / Drogaria</option>
                    <option value="BEVERAGE_LOGISTICS">Bebidas / Logística</option>
                    <option value="GENERAL">Comércio / Auto Peças / Geral</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">CNPJ (opcional)</label>
                  <input
                    type="text"
                    value={regCnpj}
                    onChange={(e) => setRegCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Identificador Único</label>
                <input
                  type="text"
                  required
                  value={regCompanyCode}
                  onChange={(e) => setRegCompanyCode(e.target.value.toLowerCase())}
                  placeholder="farmacia-central"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Nome do Administrador</label>
                <input
                  type="text"
                  required
                  value={regAdminName}
                  onChange={(e) => setRegAdminName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">E-mail do Administrador</label>
                <input
                  type="email"
                  required
                  value={regAdminEmail}
                  onChange={(e) => setRegAdminEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Senha Inicial (mín. 8 caracteres)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={regAdminPassword}
                  onChange={(e) => setRegAdminPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {submitting ? "Criando empresa..." : "Criar Empresa e Acessar"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
