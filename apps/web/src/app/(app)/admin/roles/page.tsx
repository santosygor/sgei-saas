"use client";

import React, { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { StatusBadge } from "@/components/StatusBadge";

export default function AdminRolesPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.ROLES_MANAGE);
  const canAudit = hasPermission(PERMISSIONS.AUDIT_VIEW);

  const [roles, setRoles] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function load() {
    try {
      const [rRes, cRes, aRes] = await Promise.all([
        apiFetch<{ roles: any[] }>("/roles"),
        apiFetch<{ catalog: any[] }>("/roles/catalog"),
        canAudit ? apiFetch<{ logs: any[] }>("/roles/audit") : Promise.resolve({ logs: [] }),
      ]);
      setRoles(rRes.roles);
      setCatalog(cRes.catalog);
      setLogs(aRes.logs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar cargos");
    }
  }

  useEffect(() => {
    load();
  }, [canAudit]);

  function startEdit(role: any) {
    setEditingId(role.id);
    setName(role.name);
    setDescription(role.description ?? "");
    setSelectedPerms(role.permissions ?? []);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      if (editingId) {
        await apiFetch(`/roles/${editingId}`, {
          method: "PUT",
          body: JSON.stringify({ name, description, permissions: selectedPerms }),
        });
        setFeedback("Cargo atualizado e registrado na trilha de auditoria!");
      } else {
        await apiFetch("/roles", {
          method: "POST",
          body: JSON.stringify({ name, description, permissions: selectedPerms }),
        });
        setFeedback("Novo cargo criado!");
      }
      setEditingId(null);
      setName("");
      setDescription("");
      setSelectedPerms([]);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao salvar cargo");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cargos, Permissões e Auditoria (RF008–RF013)</h1>
        <p className="text-sm text-slate-500">
          Defina cargos personalizados por empresa, associe permissões e consulte o histórico de alterações.
        </p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {feedback && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{feedback}</div>}

      {canManage && (
        <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Shield className="h-4 w-4 text-emerald-600" />
              {editingId ? `Editando Cargo: ${name}` : "Novo Cargo Personalizado"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName("");
                  setDescription("");
                  setSelectedPerms([]);
                }}
                className="text-xs text-slate-500 hover:underline"
              >
                Cancelar edição
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do cargo (ex: Farmacêutico Responsável)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição das responsabilidades" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-72 overflow-y-auto rounded-lg border border-slate-200 p-3 bg-slate-50">
            {catalog.map((perm) => {
              const checked = selectedPerms.includes(perm.code);
              return (
                <label key={perm.code} className="flex items-start gap-2 rounded p-1.5 hover:bg-white cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedPerms((prev) =>
                        e.target.checked ? [...prev, perm.code] : prev.filter((p) => p !== perm.code)
                      )
                    }
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-800">
                      [{perm.module}] {perm.label}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">{perm.code}</div>
                  </div>
                </label>
              );
            })}
          </div>

          <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            {editingId ? "Atualizar Cargo" : "Criar Cargo"}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {roles.map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-bold text-slate-900">{r.name}</div>
              {r.isSystem && <StatusBadge label="Sistema" tone="sky" />}
            </div>
            <p className="text-xs text-slate-500">{r.description || "Sem descrição"}</p>
            <div className="text-xs text-slate-600">
              {r.permissions.length} permissões • {r.usersCount} funcionários
            </div>
            {canManage && (
              <button onClick={() => startEdit(r)} className="text-xs font-semibold text-emerald-600 hover:underline">
                Editar permissões
              </button>
            )}
          </div>
        ))}
      </div>

      {canAudit && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase text-slate-500">
            Histórico de Alterações em Cargos e Permissões (RF013)
          </div>
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Data</th>
                <th className="px-4 py-2.5">Autor</th>
                <th className="px-4 py-2.5">Ação</th>
                <th className="px-4 py-2.5">Alvo</th>
                <th className="px-4 py-2.5">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 text-slate-500">{new Date(log.createdAt).toLocaleString("pt-BR")}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{log.actor?.name}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">{log.action}</td>
                  <td className="px-4 py-2.5 text-slate-600">{log.targetUser?.name ?? log.targetRole?.name ?? "—"}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-500 truncate max-w-md">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
