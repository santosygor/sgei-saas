"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Trash2, Download } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { downloadCsv } from "@/lib/csv";
import { StatusBadge } from "@/components/StatusBadge";

const BUCKET_CARDS = [
  { key: "EXPIRED", label: "Vencidos", tone: "border-rose-200 bg-rose-50/70 text-rose-800" },
  { key: "DAYS_0_15", label: "Vence em 0–15 dias", tone: "border-amber-200 bg-amber-50/70 text-amber-800" },
  { key: "DAYS_16_30", label: "Vence em 16–30 dias", tone: "border-yellow-200 bg-yellow-50/60 text-yellow-800" },
  { key: "DAYS_31_60", label: "Vence em 31–60 dias", tone: "border-sky-200 bg-sky-50/60 text-sky-800" },
];

export default function BatchesPage() {
  const { hasPermission } = useAuth();
  const canDiscard = hasPermission(PERMISSIONS.BATCHES_DISCARD);

  const [batches, setBatches] = useState<any[]>([]);
  const [bucketSummary, setBucketSummary] = useState<any>(null);
  const [alertDays, setAlertDays] = useState(30);
  const [bucketFilter, setBucketFilter] = useState<string>("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const q = bucketFilter ? `?bucket=${bucketFilter}` : "";
      const res = await apiFetch<{ batches: any[]; alertDays: number; bucketSummary: any }>(`/batches${q}`);
      setBatches(res.batches);
      setAlertDays(res.alertDays);
      setBucketSummary(res.bucketSummary);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar lotes");
    }
  }, [bucketFilter]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDiscard(batch: any) {
    const reason = window.prompt(
      `Descartar ${batch.quantity} ${batch.product.mainUnit} do lote ${batch.batchNumber}. Informe a justificativa (mín. 5 caracteres):`,
      "Produto vencido conforme conferência"
    );
    if (!reason) return;

    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ movement: any }>("/movements", {
        method: "POST",
        body: JSON.stringify({
          productId: batch.product.id,
          type: "DISCARD",
          quantity: batch.quantity,
          unitCode: batch.product.mainUnit,
          batchId: batch.id,
          reason,
        }),
      });
      setMessage(
        res.movement.status === "CONFIRMED"
          ? "Descarte registrado e saldo atualizado."
          : "Descarte enviado para aprovação hierárquica."
      );
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao registrar descarte");
    }
  }

  function exportCsv() {
    downloadCsv(
      "lotes-prevencidos-sgei.csv",
      ["SKU", "EAN", "Produto", "Lote", "Validade", "Dias p/ Vencer", "Saldo", "Unidade", "Valor em Risco (R$)", "Situação"],
      batches.map((b) => [
        b.product.sku,
        b.product.barcode ?? "",
        b.product.name,
        b.batchNumber,
        b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("pt-BR") : "Sem validade",
        b.daysToExpiry ?? "",
        b.quantity,
        b.product.mainUnit,
        b.valueAtRisk,
        b.expiryState,
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lotes, Validade FEFO e Pré-Vencidos</h1>
          <p className="text-sm text-slate-500">
            Prevenção de perdas por faixa de vencimento e valor financeiro em risco (janela de alerta: {alertDays} dias).
          </p>
        </div>
        <div className="flex items-center gap-2">
          {bucketFilter && (
            <button
              onClick={() => setBucketFilter("")}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Limpar filtro
            </button>
          )}
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </button>
        </div>
      </div>

      {/* Cards de Faixa de Pré-Vencidos (Consys-inspired) */}
      {bucketSummary && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {BUCKET_CARDS.map((card) => {
            const info = bucketSummary[card.key] ?? { count: 0, valueAtRisk: 0 };
            const active = bucketFilter === card.key;
            return (
              <button
                key={card.key}
                onClick={() => setBucketFilter(active ? "" : card.key)}
                className={`text-left rounded-xl border p-4 transition ${card.tone} ${
                  active ? "ring-2 ring-slate-900" : "hover:opacity-90"
                }`}
              >
                <div className="text-xs font-semibold uppercase tracking-wide">{card.label}</div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-2xl font-bold">{info.count} lotes</span>
                  <span className="text-sm font-semibold">
                    R$ {Number(info.valueAtRisk).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="mt-1 text-[11px] opacity-80">Clique para filtrar esta faixa</div>
              </button>
            );
          })}
        </div>
      )}

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {message && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{message}</div>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Produto</th>
              <th className="px-4 py-3">Lote</th>
              <th className="px-4 py-3">Validade / Prazo</th>
              <th className="px-4 py-3">Saldo / Valor em Risco</th>
              <th className="px-4 py-3">Situação</th>
              {canDiscard && <th className="px-4 py-3 text-right">Ações</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {batches.map((b) => (
              <tr key={b.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{b.product.name}</div>
                  <div className="text-xs font-mono text-slate-500">
                    {b.product.sku} {b.product.barcode ? `• EAN ${b.product.barcode}` : ""}
                  </div>
                </td>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">{b.batchNumber}</td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  <div>{b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("pt-BR") : "Sem validade"}</div>
                  {b.daysToExpiry !== null && (
                    <div className={b.daysToExpiry < 0 ? "text-rose-600 font-semibold" : "text-slate-500"}>
                      {b.daysToExpiry < 0
                        ? `Vencido há ${Math.abs(b.daysToExpiry)}d`
                        : `Faltam ${b.daysToExpiry}d`}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-xs">
                  <div className="font-semibold text-slate-900">
                    {b.quantity} {b.product.mainUnit}
                  </div>
                  <div className="text-slate-500">
                    R$ {Number(b.valueAtRisk).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    label={
                      b.expiryState === "EXPIRED"
                        ? "Vencido (Bloqueado)"
                        : b.expiryState === "EXPIRING_SOON"
                          ? "Pré-vencido"
                          : "Válido"
                    }
                    tone={b.expiryState === "EXPIRED" ? "rose" : b.expiryState === "EXPIRING_SOON" ? "amber" : "emerald"}
                  />
                </td>
                {canDiscard && (
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleDiscard(b)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Descartar
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {batches.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Nenhum lote encontrado para esta faixa.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
