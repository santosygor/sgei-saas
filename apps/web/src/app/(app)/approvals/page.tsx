"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Check, X } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { StatusBadge } from "@/components/StatusBadge";

export default function ApprovalsPage() {
  const { user } = useAuth();
  const [approvals, setApprovals] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ approvals: any[] }>("/approvals");
      setApprovals(res.approvals);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar aprovações");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(id: string, decision: "APPROVED" | "REJECTED") {
    let reason = "";
    if (decision === "REJECTED") {
      const input = window.prompt("Informe a justificativa da recusa (mín. 5 caracteres):");
      if (!input) return;
      reason = input;
    } else {
      reason = window.prompt("Observação da aprovação (opcional):") ?? "";
    }

    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/approvals/${id}/decide`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: reason || null }),
      });
      setSuccess(decision === "APPROVED" ? "Solicitação aprovada e efetivada!" : "Solicitação recusada.");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao processar decisão");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Aprovações Operacionais</h1>
        <p className="text-sm text-slate-500">
          Confirmação individual e aprovação hierárquica com bloqueio automático de autoaprovação (RF051 / RN007).
        </p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {success && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{success}</div>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Solicitação</th>
              <th className="px-4 py-3">Fluxo</th>
              <th className="px-4 py-3">Solicitante</th>
              <th className="px-4 py-3">Status / Revisor</th>
              <th className="px-4 py-3 text-right">Decisão</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {approvals.map((ap) => {
              const isSelfHierarchical =
                ap.approvalMode === "HIERARCHICAL_APPROVAL" && ap.requesterId === user?.id;

              return (
                <tr key={ap.id}>
                  <td className="px-4 py-3">
                    {ap.movement ? (
                      <>
                        <div className="font-semibold text-slate-900">
                          {ap.movement.type} • {ap.movement.product.name} ({ap.movement.quantityMain}{" "}
                          {ap.movement.product.mainUnit})
                        </div>
                        <div className="text-xs text-slate-500">
                          {ap.requestReason || ap.movement.reason || "Sem justificativa adicional"}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-semibold text-slate-900">
                          Ajustes de Inventário {ap.inventorySession?.code} — {ap.inventorySession?.title}
                        </div>
                        <div className="text-xs text-slate-500">{ap.requestReason}</div>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={ap.approvalMode === "INDIVIDUAL_CONFIRMATION" ? "Confirmação Individual" : "Hierárquica"}
                      tone="sky"
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div>{ap.requester.name}</div>
                    <div>{new Date(ap.createdAt).toLocaleString("pt-BR")}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={ap.status}
                      tone={ap.status === "APPROVED" ? "emerald" : ap.status === "REJECTED" ? "rose" : "amber"}
                    />
                    {ap.reviewer && (
                      <div className="mt-1 text-xs text-slate-500">
                        Por {ap.reviewer.name} {ap.reviewReason ? `— "${ap.reviewReason}"` : ""}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {ap.status === "PENDING" ? (
                      isSelfHierarchical ? (
                        <span className="text-xs text-amber-700 font-medium">
                          Autoaprovação bloqueada
                        </span>
                      ) : (
                        <div className="inline-flex gap-2">
                          <button
                            onClick={() => decide(ap.id, "APPROVED")}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" /> Aprovar
                          </button>
                          <button
                            onClick={() => decide(ap.id, "REJECTED")}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <X className="h-3.5 w-3.5" /> Recusar
                          </button>
                        </div>
                      )
                    ) : (
                      <span className="text-xs text-slate-400">Concluído</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {approvals.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  Nenhuma solicitação registrada.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
