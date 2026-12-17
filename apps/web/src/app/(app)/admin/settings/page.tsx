"use client";

import React, { useEffect, useState } from "react";
import { Settings } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export default function AdminSettingsPage() {
  const { hasPermission, refreshMe } = useAuth();
  const canManage = hasPermission(PERMISSIONS.COMPANY_SETTINGS_MANAGE);

  const [company, setCompany] = useState<any>(null);
  const [segment, setSegment] = useState<"PHARMACY" | "BEVERAGE_LOGISTICS" | "GENERAL">("GENERAL");
  const [expiryAlertDays, setExpiryAlertDays] = useState("30");
  const [qtyLimit, setQtyLimit] = useState("0");
  const [pctLimit, setPctLimit] = useState("2");
  const [invApprovalMode, setInvApprovalMode] = useState("HIERARCHICAL_APPROVAL");
  const [allowThirdCount, setAllowThirdCount] = useState(true);
  const [rules, setRules] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function load() {
    try {
      const res = await apiFetch<{ company: any; settings: any; movementRules: any[] }>("/companies/settings");
      setCompany(res.company);
      if (res.company?.segment) {
        setSegment(res.company.segment);
      }
      if (res.settings) {
        setExpiryAlertDays(String(res.settings.expiryAlertDays));
        setQtyLimit(String(res.settings.inventoryDivergenceQtyLimit));
        setPctLimit(String(res.settings.inventoryDivergencePctLimit));
        setInvApprovalMode(res.settings.inventoryApprovalMode);
        setAllowThirdCount(Boolean(res.settings.allowThirdCount));
      }
      setRules(res.movementRules ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar configurações");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiFetch("/companies/settings", {
        method: "PUT",
        body: JSON.stringify({
          segment,
          expiryAlertDays: Number(expiryAlertDays),
          inventoryDivergenceQtyLimit: Number(qtyLimit),
          inventoryDivergencePctLimit: Number(pctLimit),
          inventoryApprovalMode: invApprovalMode,
          allowThirdCount,
        }),
      });
      await refreshMe();
      setFeedback("Configurações operacionais salvas!");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao salvar configurações");
    }
  }

  async function saveRule(rule: any) {
    setError(null);
    setFeedback(null);
    try {
      await apiFetch("/companies/movement-rules", {
        method: "PUT",
        body: JSON.stringify({
          movementType: rule.movementType,
          approvalMode: rule.approvalMode,
          quantityThreshold: rule.quantityThreshold ? Number(rule.quantityThreshold) : null,
          alertThreshold: rule.alertThreshold ? Number(rule.alertThreshold) : null,
          requireReason: Boolean(rule.requireReason),
        }),
      });
      setFeedback(`Regra de ${rule.movementType} atualizada!`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao salvar regra");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Configurações Operacionais da Empresa</h1>
        <p className="text-sm text-slate-500">
          {company ? `${company.name} (ID: ${company.code})` : ""} • Parâmetros de validade, inventário e fluxos de aprovação (RN004, RN006).
        </p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {feedback && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{feedback}</div>}

      <form onSubmit={saveSettings} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Settings className="h-4 w-4 text-emerald-600" /> Parâmetros Gerais e Inventário
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
          <div>
            <label className="block text-xs font-medium text-slate-600">Segmento / Ramo</label>
            <select disabled={!canManage} value={segment} onChange={(e) => setSegment(e.target.value as any)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="PHARMACY">Farmácia / Drogaria</option>
              <option value="BEVERAGE_LOGISTICS">Bebidas / Logística</option>
              <option value="GENERAL">Comércio / Geral</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Alerta de Vencimento (dias)</label>
            <input disabled={!canManage} type="number" min="1" max="365" value={expiryAlertDays} onChange={(e) => setExpiryAlertDays(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Limite Divergência (Qtd Abs.)</label>
            <input disabled={!canManage} type="number" step="0.01" min="0" value={qtyLimit} onChange={(e) => setQtyLimit(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Limite Divergência (%)</label>
            <input disabled={!canManage} type="number" step="0.1" min="0" max="100" value={pctLimit} onChange={(e) => setPctLimit(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Aprovação de Inventário (RF064)</label>
            <select disabled={!canManage} value={invApprovalMode} onChange={(e) => setInvApprovalMode(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="NONE">Direta (sem aprovação)</option>
              <option value="INDIVIDUAL_CONFIRMATION">Confirmação Individual</option>
              <option value="HIERARCHICAL_APPROVAL">Aprovação Hierárquica</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between pt-2">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input disabled={!canManage} type="checkbox" checked={allowThirdCount} onChange={(e) => setAllowThirdCount(e.target.checked)} />
            Exigir 3ª contagem independente quando 1ª e 2ª divergirem (RF062)
          </label>
          {canManage && (
            <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              Salvar Parâmetros
            </button>
          )}
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase text-slate-500">
          Regras e Limites por Tipo de Movimentação (RF046 / RF047 / RN016)
        </div>
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Fluxo de Aprovação</th>
              <th className="px-4 py-3">Limite p/ Aprovação (Qtd)</th>
              <th className="px-4 py-3">Limite de Alerta (Qtd)</th>
              <th className="px-4 py-3">Justificativa Obrigatória</th>
              {canManage && <th className="px-4 py-3 text-right">Ação</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rules.map((r, idx) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-mono text-xs font-bold text-slate-800">{r.movementType}</td>
                <td className="px-4 py-3">
                  <select
                    disabled={!canManage}
                    value={r.approvalMode}
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, approvalMode: e.target.value };
                      setRules(next);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="NONE">Automático (NONE)</option>
                    <option value="INDIVIDUAL_CONFIRMATION">Confirmação Individual</option>
                    <option value="HIERARCHICAL_APPROVAL">Aprovação Hierárquica</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <input
                    disabled={!canManage}
                    type="number"
                    min="0"
                    value={r.quantityThreshold ?? ""}
                    placeholder="Sempre"
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, quantityThreshold: e.target.value || null };
                      setRules(next);
                    }}
                    className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    disabled={!canManage}
                    type="number"
                    min="0"
                    value={r.alertThreshold ?? ""}
                    placeholder="Sem alerta"
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, alertThreshold: e.target.value || null };
                      setRules(next);
                    }}
                    className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    disabled={!canManage}
                    type="checkbox"
                    checked={Boolean(r.requireReason)}
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, requireReason: e.target.checked };
                      setRules(next);
                    }}
                  />
                </td>
                {canManage && (
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => saveRule(r)} className="rounded-md bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800">
                      Salvar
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
