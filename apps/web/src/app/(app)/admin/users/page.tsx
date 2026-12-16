"use client";

import React, { useEffect, useState, useCallback } from "react";
import { UserPlus, ShieldAlert } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { StatusBadge } from "@/components/StatusBadge";

export default function AdminUsersPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.USERS_MANAGE);
  const canGrant = hasPermission(PERMISSIONS.PERMISSIONS_GRANT);

  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [initialPassword, setInitialPassword] = useState("Mudar@123");

  const [overrideTarget, setOverrideTarget] = useState<any | null>(null);
  const [overridePerm, setOverridePerm] = useState("");
  const [overrideEffect, setOverrideEffect] = useState<"GRANT" | "REVOKE">("GRANT");
  const [overrideReason, setOverrideReason] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [uRes, rRes, cRes] = await Promise.all([
        apiFetch<{ users: any[] }>("/users"),
        apiFetch<{ roles: any[] }>("/roles").catch(() => ({ roles: [] })),
        apiFetch<{ catalog: any[] }>("/roles/catalog"),
      ]);
      setUsers(uRes.users);
      setRoles(rRes.roles);
      setCatalog(cRes.catalog);
      if (!roleId && rRes.roles.length > 0) {
        setRoleId(rRes.roles[0].id);
      }
      if (!overridePerm && cRes.catalog.length > 0) {
        setOverridePerm(cRes.catalog[0].code);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar funcionários");
    }
  }, [roleId, overridePerm]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({ name, email, roleId, initialPassword }),
      });
      setName("");
      setEmail("");
      setFeedback("Funcionário cadastrado! No 1º acesso será obrigatória a troca da senha.");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao cadastrar funcionário");
    }
  }

  async function changeStatus(id: string, status: "ACTIVE" | "BLOCKED" | "INACTIVE") {
    setError(null);
    try {
      await apiFetch(`/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao atualizar status");
    }
  }

  async function terminateUser(id: string) {
    if (!window.confirm("Confirmar desligamento? O acesso e todas as sessões serão revogados imediatamente, preservando o histórico.")) return;
    setError(null);
    try {
      await apiFetch(`/users/${id}/terminate`, { method: "POST" });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao desligar funcionário");
    }
  }

  async function handleSaveOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!overrideTarget) return;
    setError(null);
    try {
      await apiFetch(`/users/${overrideTarget.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({
          permissionCode: overridePerm,
          effect: overrideEffect,
          reason: overrideReason || undefined,
        }),
      });
      setOverrideTarget(null);
      setOverrideReason("");
      setFeedback("Exceção individual aplicada e registrada na auditoria!");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao aplicar permissão individual");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Funcionários e Permissões Individuais</h1>
        <p className="text-sm text-slate-500">
          Cadastro com senha inicial obrigatória no 1º acesso, bloqueio, desligamento e concessão/revogação individual.
        </p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {feedback && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{feedback}</div>}

      {canManage && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <UserPlus className="h-4 w-4 text-emerald-600" /> Cadastrar Funcionário (RF003 / RF005)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome completo" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail corporativo" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <select required value={roleId} onChange={(e) => setRoleId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <input required minLength={8} value={initialPassword} onChange={(e) => setInitialPassword(e.target.value)} placeholder="Senha inicial" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Cadastrar Funcionário
          </button>
        </form>
      )}

      {overrideTarget && (
        <form onSubmit={handleSaveOverride} className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              Permissão Individual para {overrideTarget.name} (RF011 / RF012)
            </h3>
            <button type="button" onClick={() => setOverrideTarget(null)} className="text-xs text-slate-500 hover:underline">
              Fechar
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select value={overridePerm} onChange={(e) => setOverridePerm(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm">
              {catalog.map((c) => (
                <option key={c.code} value={c.code}>[{c.module}] {c.label} ({c.code})</option>
              ))}
            </select>
            <select value={overrideEffect} onChange={(e) => setOverrideEffect(e.target.value as any)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm">
              <option value="GRANT">Conceder (GRANT)</option>
              <option value="REVOKE">Revogar (REVOKE)</option>
            </select>
            <input value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="Motivo (opcional)" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
          </div>
          <button type="submit" className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
            Aplicar Exceção Individual
          </button>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Funcionário</th>
              <th className="px-4 py-3">Cargo Principal</th>
              <th className="px-4 py-3">Exceções Individuais</th>
              <th className="px-4 py-3">Status</th>
              {(canManage || canGrant) && <th className="px-4 py-3 text-right">Ações</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-4 py-3 text-slate-700">{u.role.name}</td>
                <td className="px-4 py-3 text-xs">
                  {u.overrides?.length > 0
                    ? u.overrides.map((o: any) => (
                        <span
                          key={o.id}
                          className={`mr-1 inline-block rounded px-1.5 py-0.5 font-mono ${
                            o.effect === "GRANT" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {o.effect === "GRANT" ? "+" : "-"}
                          {o.permissionCode}
                        </span>
                      ))
                    : "Nenhuma"}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    label={u.status}
                    tone={u.status === "ACTIVE" ? "emerald" : u.status === "BLOCKED" ? "amber" : "rose"}
                  />
                </td>
                {(canManage || canGrant) && (
                  <td className="px-4 py-3 text-right space-x-2">
                    {canGrant && u.status !== "TERMINATED" && (
                      <button onClick={() => setOverrideTarget(u)} className="text-xs font-medium text-sky-600 hover:underline">
                        Permissões
                      </button>
                    )}
                    {canManage && u.id !== currentUser?.id && u.status !== "TERMINATED" && (
                      <>
                        {u.status === "ACTIVE" ? (
                          <button onClick={() => changeStatus(u.id, "BLOCKED")} className="text-xs font-medium text-amber-600 hover:underline">
                            Bloquear
                          </button>
                        ) : (
                          <button onClick={() => changeStatus(u.id, "ACTIVE")} className="text-xs font-medium text-emerald-600 hover:underline">
                            Reativar
                          </button>
                        )}
                        <button onClick={() => terminateUser(u.id)} className="text-xs font-medium text-rose-600 hover:underline">
                          Desligar
                        </button>
                      </>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
