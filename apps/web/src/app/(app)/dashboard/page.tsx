"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  PackageX,
  CalendarX2,
  Clock,
  DollarSign,
  CheckCircle2,
  ClipboardCheck,
  ArrowRight,
  Package,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/dashboard")
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Erro ao carregar dashboard"));
  }, []);

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
        ))}
      </div>
    );
  }

  const { operational, managerial, pendingApprovals, activeInventories, alertDays } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Operacional e Gerencial
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Monitoramento em tempo real de saldos, validades (janela de {alertDays} dias), aprovações e inventários.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/batches"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            Ver Pré-Vencidos <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition"
          >
            Sugestão de Compra
          </Link>
        </div>
      </div>

      {/* KPIs Clínicos */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Estoque Baixo</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
            {operational.lowStockCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Abaixo do mínimo</div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Sem Estoque</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <PackageX className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-rose-600 tabular-nums">
            {operational.outOfStockCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Ruptura total</div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Lotes Vencidos</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
              <CalendarX2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-rose-700 tabular-nums">
            {operational.expiredBatchesCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Bloqueados p/ venda</div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pré-Vencidos</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold text-amber-600 tabular-nums">
            {operational.expiringSoonCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Nos próximos {alertDays} dias</div>
        </div>

        {managerial ? (
          <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/50 p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">Valor em Estoque</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <DollarSign className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-emerald-700 tabular-nums">
              R$ {Number(managerial.totalStockValue ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
            </div>
            <div className="mt-1 text-xs text-emerald-700/80">
              {operational.totalActiveProducts} produtos ativos
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Produtos Ativos</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                <Package className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
              {operational.totalActiveProducts}
            </div>
            <div className="mt-1 text-xs text-slate-500">Catálogo em operação</div>
          </div>
        )}
      </div>

      {/* Aprovações e Inventários */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Aprovações Pendentes
            </h2>
            <Link href="/approvals" className="text-xs font-semibold text-emerald-600 hover:underline">
              Ver fila completa
            </Link>
          </div>

          {pendingApprovals.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Nenhuma solicitação aguardando decisão.
            </p>
          ) : (
            <div className="space-y-2.5">
              {pendingApprovals.map((ap: any) => (
                <div
                  key={ap.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-800">
                      {ap.movement
                        ? `${ap.movement.type} • ${ap.movement.product.name} (${ap.movement.quantityMain} ${ap.movement.product.mainUnit})`
                        : `Inventário ${ap.inventorySession?.code} — ${ap.inventorySession?.title}`}
                    </div>
                    <div className="text-xs text-slate-500">Solicitante: {ap.requester.name}</div>
                  </div>
                  <StatusBadge
                    label={ap.approvalMode === "INDIVIDUAL_CONFIRMATION" ? "Confirmação" : "Hierárquica"}
                    tone="amber"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <ClipboardCheck className="h-4 w-4 text-sky-600" />
              Inventários em Andamento
            </h2>
            <Link href="/inventory" className="text-xs font-semibold text-emerald-600 hover:underline">
              Abrir inventários
            </Link>
          </div>

          {activeInventories.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Nenhum inventário ativo no momento.
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeInventories.map((inv: any) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-800">
                      {inv.code} — {inv.title}
                    </div>
                    <div className="text-xs text-slate-500">
                      {inv.totalItems} itens • {inv.pendingItems} pendentes • {inv.divergenceItems} divergências
                    </div>
                  </div>
                  <StatusBadge label={inv.status} tone="sky" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Alertas de Vencimento e Movimentações */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Lotes Vencidos e Pré-Vencidos</h2>
          <div className="space-y-2.5">
            {[...operational.expiredBatches, ...operational.expiringSoonBatches].slice(0, 8).map((b: any) => {
              const expired = operational.expiredBatches.some((x: any) => x.id === b.id);
              return (
                <div key={b.id} className="flex items-center justify-between border-b border-slate-100 pb-2.5 text-sm last:border-0 last:pb-0">
                  <div>
                    <span className="font-medium text-slate-800">{b.product.name}</span>{" "}
                    <span className="text-xs font-mono text-slate-500">({b.batchNumber})</span>
                    <div className="text-xs text-slate-500 tabular-nums">
                      Saldo: {b.quantity} {b.product.mainUnit} • Validade:{" "}
                      {b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("pt-BR") : "-"}
                    </div>
                  </div>
                  <StatusBadge label={expired ? "Vencido" : "A vencer"} tone={expired ? "rose" : "amber"} />
                </div>
              );
            })}
            {operational.expiredBatches.length === 0 && operational.expiringSoonBatches.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                Nenhum alerta de validade no período.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Movimentações Recentes</h2>
          <div className="space-y-2.5">
            {operational.recentMovements.slice(0, 8).map((m: any) => (
              <div key={m.id} className="flex items-center justify-between border-b border-slate-100 pb-2.5 text-sm last:border-0 last:pb-0">
                <div>
                  <div className="font-medium text-slate-800">{m.product.name}</div>
                  <div className="text-xs text-slate-500">
                    {m.type} • <span className="tabular-nums">{m.quantityMain}</span> {m.product.mainUnit} • por {m.requestedBy.name}
                  </div>
                </div>
                <StatusBadge
                  label={m.status}
                  tone={m.status === "CONFIRMED" ? "emerald" : m.status === "REJECTED" ? "rose" : "amber"}
                />
              </div>
            ))}
            {operational.recentMovements.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                Nenhuma movimentação registrada nos últimos 30 dias.
              </p>
            )}
          </div>
        </div>
      </div>

      {managerial && managerial.movementSummary30d.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Resumo Gerencial de Movimentações Confirmadas (30 dias)
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {managerial.movementSummary30d.map((item: any) => (
              <div key={item.type} className="rounded-xl bg-slate-50 p-3.5 border border-slate-200/60">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{item.type}</div>
                <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">{item.count} ops</div>
                <div className="text-xs text-slate-600 tabular-nums">Qtd: {item.totalQuantity}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
