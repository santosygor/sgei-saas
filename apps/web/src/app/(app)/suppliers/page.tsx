"use client";

import React, { useEffect, useState } from "react";
import { Truck } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { StatusBadge } from "@/components/StatusBadge";

export default function SuppliersPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.SUPPLIERS_MANAGE);

  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [document, setDocument] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const res = await apiFetch<{ suppliers: any[] }>("/suppliers?includeInactive=true");
      setSuppliers(res.suppliers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar fornecedores");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/suppliers", {
        method: "POST",
        body: JSON.stringify({ name, document, email, phone }),
      });
      setName("");
      setDocument("");
      setEmail("");
      setPhone("");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao cadastrar fornecedor");
    }
  }

  async function toggleArchive(id: string) {
    await apiFetch(`/suppliers/${id}/archive`, { method: "POST" });
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Fornecedores</h1>
        <p className="text-sm text-slate-500">Cadastro e gestão de fornecedores associados às entradas de estoque.</p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}

      {canManage && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Truck className="h-4 w-4 text-emerald-600" /> Novo Fornecedor
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Razão social / Nome" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input value={document} onChange={(e) => setDocument(e.target.value)} placeholder="CNPJ / CPF" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Telefone" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Cadastrar Fornecedor
          </button>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Fornecedor</th>
              <th className="px-4 py-3">Documento</th>
              <th className="px-4 py-3">Contato</th>
              <th className="px-4 py-3">Status</th>
              {canManage && <th className="px-4 py-3 text-right">Ações</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {suppliers.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-600">{s.document || "—"}</td>
                <td className="px-4 py-3 text-slate-600">
                  {[s.email, s.phone].filter(Boolean).join(" • ") || "—"}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge label={s.isActive ? "Ativo" : "Arquivado"} tone={s.isActive ? "emerald" : "slate"} />
                </td>
                {canManage && (
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => toggleArchive(s.id)} className="text-xs font-medium text-slate-600 hover:underline">
                      {s.isActive ? "Arquivar" : "Reativar"}
                    </button>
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
