"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { ClipboardCheck, Play, CheckCircle, Download, EyeOff } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { downloadCsv } from "@/lib/csv";
import { StatusBadge } from "@/components/StatusBadge";

export default function InventoryPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission(PERMISSIONS.INVENTORY_CREATE);
  const canCount = hasPermission(PERMISSIONS.INVENTORY_COUNT);
  const canResolve = hasPermission(PERMISSIONS.INVENTORY_RESOLVE_DIVERGENCE);

  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedSession, setSelectedSession] = useState<any | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [title, setTitle] = useState("");
  const [blindCount, setBlindCount] = useState(true);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [countInputs, setCountInputs] = useState<Record<string, string>>({});

  // Ergonomia de contagem (busca + filtro + Enter p/ próximo)
  const [itemFilter, setItemFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "COUNTABLE" | "ANALYSIS">("ALL");
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const [sessRes, prodRes] = await Promise.all([
        apiFetch<{ sessions: any[] }>("/inventory"),
        apiFetch<{ products: any[] }>("/products?limit=100"),
      ]);
      setSessions(sessRes.sessions);
      setProducts(prodRes.products);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar inventários");
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  async function openSessionDetail(id: string) {
    setError(null);
    try {
      const res = await apiFetch<{ session: any }>(`/inventory/${id}`);
      setSelectedSession(res.session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao abrir inventário");
    }
  }

  async function handleCreateInventory(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ session: any }>("/inventory", {
        method: "POST",
        body: JSON.stringify({
          title,
          blindCount,
          productIds: selectedProductIds.length > 0 ? selectedProductIds : undefined,
        }),
      });
      setTitle("");
      setSelectedProductIds([]);
      setFeedback(
        `Inventário ${res.session.code} iniciado${blindCount ? " em modo Contagem Cega" : ""}!`
      );
      await loadSessions();
      await openSessionDetail(res.session.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao abrir inventário");
    }
  }

  async function handleRegisterCount(itemId: string, countableIdsInOrder: string[]) {
    if (!selectedSession) return;
    const raw = countInputs[itemId];
    if (raw === undefined || raw === "") return;

    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ evaluation: any }>(`/inventory/${selectedSession.id}/counts`, {
        method: "POST",
        body: JSON.stringify({
          inventoryItemId: itemId,
          countedQuantity: Number(raw),
        }),
      });
      setCountInputs((prev) => ({ ...prev, [itemId]: "" }));
      setFeedback(`Contagem registrada → Status do item: ${res.evaluation.nextStatus}`);
      await openSessionDetail(selectedSession.id);
      await loadSessions();

      // Foca automaticamente no próximo item contável (estilo coletor / Consys)
      const currentIdx = countableIdsInOrder.indexOf(itemId);
      const nextId = countableIdsInOrder[currentIdx + 1];
      if (nextId) {
        setTimeout(() => inputRefs.current[nextId]?.focus(), 60);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao registrar contagem");
    }
  }

  async function handleResolveDivergence(itemId: string) {
    if (!selectedSession) return;
    const qtyStr = window.prompt("Informe a quantidade final oficial após análise:");
    if (qtyStr === null || qtyStr === "") return;
    const reason = window.prompt("Justificativa da análise de divergência (mín. 5 caracteres):");
    if (!reason) return;

    setError(null);
    try {
      await apiFetch(`/inventory/${selectedSession.id}/items/${itemId}/resolve`, {
        method: "POST",
        body: JSON.stringify({
          finalQuantity: Number(qtyStr),
          resolutionReason: reason,
        }),
      });
      setFeedback("Divergência resolvida!");
      await openSessionDetail(selectedSession.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao resolver divergência");
    }
  }

  async function handleFinalize() {
    if (!selectedSession) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ status: string; message: string }>(
        `/inventory/${selectedSession.id}/finalize`,
        { method: "POST" }
      );
      setFeedback(res.message);
      await openSessionDetail(selectedSession.id);
      await loadSessions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao finalizar inventário");
    }
  }

  function exportInventoryCsv() {
    if (!selectedSession) return;
    downloadCsv(
      `inventario-${selectedSession.code}.csv`,
      ["SKU", "EAN", "Produto", "Lote", "Unidade", "Esperado", "1a Contagem", "2a Contagem", "3a Contagem", "Qtd Final", "Divergencia", "Status"],
      selectedSession.items.map((item: any) => {
        const c1 = item.counts.find((c: any) => c.round === 1)?.countedQuantity ?? "";
        const c2 = item.counts.find((c: any) => c.round === 2)?.countedQuantity ?? "";
        const c3 = item.counts.find((c: any) => c.round === 3)?.countedQuantity ?? "";
        return [
          item.product.sku,
          item.product.barcode ?? "",
          item.product.name,
          item.batch?.batchNumber ?? "Sem lote",
          item.product.mainUnit,
          item.blindMasked ? "CONTAGEM CEGA" : item.expectedStock,
          c1,
          c2,
          c3,
          item.finalQuantity ?? "",
          item.divergenceQty ?? "",
          item.status,
        ];
      })
    );
  }

  const filteredItems = selectedSession
    ? selectedSession.items.filter((item: any) => {
        const q = itemFilter.trim().toLowerCase();
        if (q) {
          const matchesText =
            item.product.name.toLowerCase().includes(q) ||
            item.product.sku.toLowerCase().includes(q) ||
            (item.product.barcode ?? "").toLowerCase().includes(q) ||
            (item.batch?.batchNumber ?? "").toLowerCase().includes(q);
          if (!matchesText) return false;
        }
        if (statusFilter === "COUNTABLE") {
          return (
            item.status === "PENDING" ||
            item.status === "RECOUNT_REQUIRED" ||
            item.status === "THIRD_COUNT_REQUIRED"
          );
        }
        if (statusFilter === "ANALYSIS") {
          return item.status === "PENDING_ANALYSIS";
        }
        return true;
      })
    : [];

  const countableIds = filteredItems
    .filter(
      (i: any) =>
        i.status === "PENDING" ||
        i.status === "RECOUNT_REQUIRED" ||
        i.status === "THIRD_COUNT_REQUIRED"
    )
    .map((i: any) => i.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Inventário Físico e Balanço Inteligente</h1>
        <p className="text-sm text-slate-500">
          Contagem cega opcional, navegação rápida com Enter, busca por EAN/SKU, 2ª/3ª contagem e reconstrução temporal.
        </p>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {feedback && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{feedback}</div>}

      {canCreate && (
        <form onSubmit={handleCreateInventory} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Play className="h-4 w-4 text-emerald-600" /> Iniciar Novo Inventário (RF053 / RF054)
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Inventário Mensal Medicamentos — Dez/2026"
              className="flex-1 min-w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={blindCount}
                onChange={(e) => setBlindCount(e.target.checked)}
              />
              <EyeOff className="h-3.5 w-3.5 text-slate-500" />
              Contagem Cega (recomendado)
            </label>
            <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              Abrir Inventário
            </button>
          </div>
          <div className="text-xs text-slate-500">
            Seleção de produtos (deixe desmarcado para incluir todos os {products.length} produtos ativos):
            <div className="mt-2 flex flex-wrap gap-2">
              {products.map((p) => {
                const checked = selectedProductIds.includes(p.id);
                return (
                  <label key={p.id} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedProductIds((prev) =>
                          e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                        );
                      }}
                    />
                    {p.sku} - {p.name}
                  </label>
                );
              })}
            </div>
          </div>
        </form>
      )}

      {/* Lista de Sessões */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {sessions.map((s) => (
          <button
            key={s.id}
            onClick={() => openSessionDetail(s.id)}
            className={`text-left rounded-xl border p-4 transition ${
              selectedSession?.id === s.id
                ? "border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-slate-600">{s.code}</span>
              <div className="flex items-center gap-1.5">
                {s.blindCount && <StatusBadge label="Cega" tone="slate" />}
                <StatusBadge
                  label={s.status}
                  tone={s.status === "CLOSED" ? "emerald" : s.status === "ANALYSIS" ? "rose" : "sky"}
                />
              </div>
            </div>
            <div className="mt-1.5 font-semibold text-slate-900">{s.title}</div>
            <div className="mt-2 text-xs text-slate-500">
              {s.summary.totalItems} itens • {s.summary.pending} pendentes • {s.summary.recountRequired} recontagem •{" "}
              {s.summary.pendingAnalysis} análise
            </div>
          </button>
        ))}
      </div>

      {/* Detalhe do Inventário Selecionado */}
      {selectedSession && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <ClipboardCheck className="h-4 w-4 text-emerald-600" />
                {selectedSession.code} — {selectedSession.title}
                {selectedSession.blindCount && <StatusBadge label="Contagem Cega" tone="slate" />}
              </h3>
              <p className="text-xs text-slate-500">
                Iniciado em {new Date(selectedSession.startedAt).toLocaleString("pt-BR")} por {selectedSession.createdBy.name} •
                Pressione <kbd className="rounded bg-white px-1 border border-slate-200 font-mono">Enter</kbd> após digitar para gravar e ir ao próximo item.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={exportInventoryCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" /> Exportar Folha CSV
              </button>
              {canCreate &&
                selectedSession.status !== "CLOSED" &&
                selectedSession.status !== "PENDING_APPROVAL" && (
                  <button
                    onClick={handleFinalize}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <CheckCircle className="h-3.5 w-3.5" /> Concluir & Solicitar Ajustes
                  </button>
                )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
            <input
              type="search"
              value={itemFilter}
              onChange={(e) => setItemFilter(e.target.value)}
              placeholder="Filtrar ou bipar EAN / SKU / Lote / Produto..."
              className="w-full sm:w-80 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            <div className="flex gap-1.5">
              {[
                { key: "ALL", label: "Todos" },
                { key: "COUNTABLE", label: "A contar / Recontar" },
                { key: "ANALYSIS", label: "Em análise" },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setStatusFilter(f.key as any)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold border ${
                    statusFilter === f.key
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Produto / Lote</th>
                <th className="px-4 py-3">Ref. Inicial → Esperado</th>
                <th className="px-4 py-3">Contagens (1ª / 2ª / 3ª)</th>
                <th className="px-4 py-3">Final / Divergência</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((item: any) => {
                const canInputCount =
                  canCount &&
                  (item.status === "PENDING" ||
                    item.status === "RECOUNT_REQUIRED" ||
                    item.status === "THIRD_COUNT_REQUIRED");

                const nextRoundLabel =
                  item.status === "PENDING"
                    ? "1ª"
                    : item.status === "RECOUNT_REQUIRED"
                      ? "2ª"
                      : item.status === "THIRD_COUNT_REQUIRED"
                        ? "3ª"
                        : "";

                return (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{item.product.name}</div>
                      <div className="text-xs text-slate-500">
                        {item.batch ? `Lote: ${item.batch.batchNumber}` : "Contagem total (sem lote)"} •{" "}
                        {item.product.sku} {item.product.barcode ? `• EAN ${item.product.barcode}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {item.blindMasked ? (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-slate-600">
                          <EyeOff className="h-3 w-3" /> Oculto (Contagem Cega)
                        </span>
                      ) : (
                        <>
                          <div>Ref: {item.referenceStock}</div>
                          <div className="font-semibold text-slate-800">Esperado: {item.expectedStock}</div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {item.counts.length > 0
                        ? item.counts.map((c: any) => `${c.round}ª: ${c.countedQuantity}`).join(" | ")
                        : "Aguardando 1ª contagem"}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>
                        Final: <strong>{item.finalQuantity ?? "—"}</strong>
                      </div>
                      {!item.blindMasked && item.divergenceQty !== null && (
                        <div className="text-slate-500">
                          Dif: {item.divergenceQty} ({item.divergencePct}%)
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={item.status}
                        tone={
                          item.status === "COUNTED_OK" || item.status === "RESOLVED" || item.status === "ADJUSTED"
                            ? "emerald"
                            : item.status === "PENDING_ANALYSIS"
                              ? "rose"
                              : "amber"
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canInputCount && (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            ref={(el) => {
                              inputRefs.current[item.id] = el;
                            }}
                            type="number"
                            step="0.0001"
                            min="0"
                            value={countInputs[item.id] ?? ""}
                            onChange={(e) =>
                              setCountInputs((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleRegisterCount(item.id, countableIds);
                              }
                            }}
                            placeholder={`Qtd ${nextRoundLabel}`}
                            className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs"
                          />
                          <button
                            onClick={() => handleRegisterCount(item.id, countableIds)}
                            className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Contar {nextRoundLabel}
                          </button>
                        </div>
                      )}
                      {canResolve && item.status === "PENDING_ANALYSIS" && (
                        <button
                          onClick={() => handleResolveDivergence(item.id)}
                          className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Analisar & Definir
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
