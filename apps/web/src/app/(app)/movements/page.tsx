"use client";

import React, { Suspense, useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeftRight, Plus, Trash2, Download, Barcode, CheckCheck, FileCode2 } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { downloadCsv } from "@/lib/csv";
import { StatusBadge } from "@/components/StatusBadge";

type MovementType = "INBOUND" | "OUTBOUND" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "DISCARD";

interface QueuedItem {
  localId: string;
  productId: string;
  productName: string;
  mainUnit: string;
  type: MovementType;
  quantity: number;
  unitCode: string;
  supplierId: string | null;
  unitCost: number | null;
  batchNumber: string | null;
  expiryDate: string | null;
  manualBatchSelection: boolean;
  batchId: string | null;
  manualBatchReason: string | null;
  reason: string | null;
}

function MovementsContent() {
  const { hasPermission } = useAuth();
  const canManualBatch = hasPermission(PERMISSIONS.BATCHES_MANUAL_SELECT);
  const searchParams = useSearchParams();

  const [products, setProducts] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [productBatches, setProductBatches] = useState<any[]>([]);

  const [scanInput, setScanInput] = useState("");
  const [productId, setProductId] = useState(searchParams.get("productId") ?? "");
  const [type, setType] = useState<MovementType>(
    (searchParams.get("type") as MovementType) || "OUTBOUND"
  );
  const [quantity, setQuantity] = useState("1");
  const [unitCode, setUnitCode] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [manualBatchSelection, setManualBatchSelection] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [manualBatchReason, setManualBatchReason] = useState("");
  const [reason, setReason] = useState("");

  const [fefoPreview, setFefoPreview] = useState<any>(null);
  const [queue, setQueue] = useState<QueuedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const qtyInputRef = useRef<HTMLInputElement>(null);
  const selectedProduct = products.find((p) => p.id === productId);

  const loadAll = useCallback(async () => {
    try {
      const [prodRes, movRes, supRes] = await Promise.all([
        apiFetch<{ products: any[] }>("/products?limit=100"),
        apiFetch<{ movements: any[] }>("/movements?limit=50"),
        apiFetch<{ suppliers: any[] }>("/suppliers").catch(() => ({ suppliers: [] })),
      ]);
      setProducts(prodRes.products);
      setMovements(movRes.movements);
      setSuppliers(supRes.suppliers);

      const paramProd = searchParams.get("productId");
      if (paramProd && prodRes.products.some((p) => p.id === paramProd)) {
        const p = prodRes.products.find((x) => x.id === paramProd);
        setProductId(p.id);
        setUnitCode(p.mainUnit);
      } else if (!productId && prodRes.products.length > 0) {
        setProductId(prodRes.products[0].id);
        setUnitCode(prodRes.products[0].mainUnit);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar movimentações");
    }
  }, [productId, searchParams]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const pType = searchParams.get("type") as MovementType | null;
    if (pType) setType(pType);
  }, [searchParams]);

  useEffect(() => {
    if (!selectedProduct) return;
    setUnitCode(selectedProduct.mainUnit);
    if (selectedProduct.requiresBatch) {
      apiFetch<{ batches: any[] }>(`/batches?productId=${selectedProduct.id}`)
        .then((r) => setProductBatches(r.batches))
        .catch(() => setProductBatches([]));
    } else {
      setProductBatches([]);
    }
  }, [selectedProduct?.id]);

  // Preview automático FEFO e conversão ao digitar quantidade de saída
  useEffect(() => {
    const numQty = Number(quantity);
    if (type !== "OUTBOUND" || manualBatchSelection || !productId || !unitCode || !(numQty > 0)) {
      setFefoPreview(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ preview: any }>("/movements/preview-fefo", {
          method: "POST",
          body: JSON.stringify({ productId, quantity: numQty, unitCode }),
        });
        setFefoPreview(res.preview);
      } catch {
        setFefoPreview(null);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [type, manualBatchSelection, productId, quantity, unitCode]);

  function handleBarcodeScan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = scanInput.trim().toLowerCase();
    if (!q) return;

    const match =
      products.find((p) => p.barcode?.toLowerCase() === q || p.sku.toLowerCase() === q) ??
      products.find((p) => p.name.toLowerCase().includes(q));

    if (match) {
      setProductId(match.id);
      setUnitCode(match.mainUnit);
      setScanInput("");
      setError(null);
      setTimeout(() => qtyInputRef.current?.select(), 20);
    } else {
      setError(`Nenhum produto localizado para o código/termo "${scanInput}".`);
    }
  }

  function buildPayload(): Omit<QueuedItem, "localId" | "productName" | "mainUnit"> {
    return {
      productId,
      type,
      quantity: Number(quantity),
      unitCode,
      supplierId: supplierId || null,
      unitCost: unitCost ? Number(unitCost) : null,
      batchNumber: batchNumber || null,
      expiryDate: expiryDate || null,
      manualBatchSelection: type === "OUTBOUND" ? manualBatchSelection : false,
      batchId:
        (type === "OUTBOUND" && manualBatchSelection) || type === "DISCARD" || type === "ADJUSTMENT_OUT"
          ? batchId || null
          : null,
      manualBatchReason: manualBatchSelection ? manualBatchReason : null,
      reason: reason || null,
    };
  }

  async function handleSubmitSingle(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ movement: any; alertTriggered: boolean }>("/movements", {
        method: "POST",
        body: JSON.stringify(buildPayload()),
      });
      const st = res.movement.status;
      setFeedback(
        st === "CONFIRMED"
          ? `Movimentação confirmada (${res.movement.quantityMain} ${res.movement.product.mainUnit}).${res.alertTriggered ? " Atenção: limite de alerta operacional atingido!" : ""}`
          : `Movimentação criada com status ${st} e enviada para aprovação.`
      );
      setReason("");
      setManualBatchReason("");
      setBatchNumber("");
      loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao registrar movimentação");
    }
  }

  function handleAddToQueue() {
    if (!selectedProduct || !(Number(quantity) > 0)) return;
    setError(null);
    setQueue((prev) => [
      ...prev,
      {
        localId: `${Date.now()}-${Math.random()}`,
        productName: selectedProduct.name,
        mainUnit: selectedProduct.mainUnit,
        ...buildPayload(),
      },
    ]);
    setQuantity("1");
    setBatchNumber("");
    setReason("");
    setManualBatchReason("");
  }

  async function handleCommitBatch() {
    if (queue.length === 0) return;
    setError(null);
    setFeedback(null);
    try {
      const items = queue.map(({ localId: _l, productName: _n, mainUnit: _u, ...rest }) => rest);
      const res = await apiFetch<{ movements: any[]; alertCount: number }>("/movements/batch", {
        method: "POST",
        body: JSON.stringify({ items }),
      });
      setQueue([]);
      setFeedback(
        `Romaneio com ${res.movements.length} movimentação(ões) processado em transação única!${
          res.alertCount > 0 ? ` (${res.alertCount} alerta(s) operacional(is))` : ""
        }`
      );
      loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao efetivar romaneio multi-itens");
    }
  }

  function exportHistoryCsv() {
    downloadCsv(
      "historico-movimentacoes-sgei.csv",
      ["Data", "Tipo", "SKU", "Produto", "Qtd Informada", "Unidade", "Fator", "Qtd Principal", "Lotes", "Responsavel", "Status", "Motivo"],
      movements.map((m) => [
        new Date(m.createdAt).toLocaleString("pt-BR"),
        m.type,
        m.product.sku,
        m.product.name,
        m.originalQuantity,
        m.originalUnit,
        m.conversionFactorUsed,
        m.quantityMain,
        m.allocations?.length > 0
          ? m.allocations.map((a: any) => `${a.batch.batchNumber}(${a.quantityMain})`).join(" | ")
          : m.batch?.batchNumber ?? "",
        m.requestedBy.name,
        m.status,
        m.reason ?? "",
      ])
    );
  }

  const availableUnits = selectedProduct
    ? [
        { unitCode: selectedProduct.mainUnit, label: `${selectedProduct.mainUnit} (Principal)` },
        ...(selectedProduct.unitConversions ?? []).map((u: any) => ({
          unitCode: u.unitCode,
          label: `${u.unitCode} (${u.factorToMain} ${selectedProduct.mainUnit})`,
        })),
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Movimentações, Leitor EAN & Romaneio</h1>
          <p className="text-sm text-slate-500">
            Lançamento individual ou multi-itens com preview FEFO, conversão automática e histórico imutável.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/nfe"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <FileCode2 className="h-3.5 w-3.5" /> Importar XML NF-e
          </Link>
          <button
            onClick={exportHistoryCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Exportar Histórico CSV
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {feedback && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{feedback}</div>}

      <form onSubmit={handleSubmitSingle} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ArrowLeftRight className="h-4 w-4 text-emerald-600" /> Registrar Movimentação
          </h2>
          <div className="relative w-full sm:w-80">
            <Barcode className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={handleBarcodeScan}
              placeholder="Bipar EAN / digitar SKU + Enter..."
              className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 py-1.5 text-sm focus:bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600">Produto</label>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.sku}] {p.name} (Saldo: {p.currentStock} {p.mainUnit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Tipo de Operação</label>
            <select value={type} onChange={(e) => setType(e.target.value as MovementType)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="INBOUND">Entrada (INBOUND)</option>
              <option value="OUTBOUND">Saída (OUTBOUND - FEFO)</option>
              <option value="ADJUSTMENT_IN">Ajuste Positivo</option>
              <option value="ADJUSTMENT_OUT">Ajuste Negativo</option>
              <option value="DISCARD">Descarte de Lote</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">Qtd</label>
              <input ref={qtyInputRef} type="number" step="0.0001" min="0.0001" required value={quantity} onChange={(e) => setQuantity(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Unidade</label>
              <select value={unitCode} onChange={(e) => setUnitCode(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm">
                {availableUnits.map((u) => (
                  <option key={u.unitCode} value={u.unitCode}>{u.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Preview FEFO ao vivo */}
        {fefoPreview && (
          <div className={`rounded-lg border p-3 text-xs ${fefoPreview.shortBy > 0 ? "border-rose-200 bg-rose-50 text-rose-800" : "border-sky-200 bg-sky-50 text-sky-900"}`}>
            <div className="font-semibold">
              Preview da Saída: {quantity} {unitCode} = {fefoPreview.quantityMain} {fefoPreview.mainUnit} (Fator {fefoPreview.factorToMain}x)
            </div>
            {fefoPreview.requiresBatch && (
              <div className="mt-1">
                {fefoPreview.allocations.length > 0 && (
                  <span>
                    Alocação FEFO prevista:{" "}
                    {fefoPreview.allocations
                      .map((a: any) => `${a.batchNumber} (${a.quantity} ${fefoPreview.mainUnit})`)
                      .join(" + ")}
                  </span>
                )}
                {fefoPreview.shortBy > 0 && (
                  <span className="ml-2 font-bold text-rose-700">
                    • Saldo válido insuficiente (faltam {fefoPreview.shortBy} {fefoPreview.mainUnit})
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {(type === "INBOUND" || type === "ADJUSTMENT_IN") && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 rounded-lg bg-slate-50 p-3 border border-slate-200/70">
            {type === "INBOUND" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Fornecedor (RF029)</label>
                  <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm">
                    <option value="">Opcional</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Custo Unit. (unid. principal)</label>
                  <input type="number" step="0.01" min="0" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
                </div>
              </>
            )}
            {selectedProduct?.requiresBatch && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Número do Lote *</label>
                  <input required value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} placeholder="LOTE-2026-X" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">
                    Validade {selectedProduct.requiresExpiry ? "*" : "(opcional)"}
                  </label>
                  <input type="date" required={selectedProduct.requiresExpiry} value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
                </div>
              </>
            )}
          </div>
        )}

        {type === "OUTBOUND" && selectedProduct?.requiresBatch && (
          <div className="rounded-lg bg-slate-50 p-3 border border-slate-200/70 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                Seleção padrão: <strong>FEFO Automático</strong> (prioriza vencimento mais próximo e bloqueia vencidos).
              </span>
              {canManualBatch && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input type="checkbox" checked={manualBatchSelection} onChange={(e) => setManualBatchSelection(e.target.checked)} />
                  Selecionar lote manualmente (RF043)
                </label>
              )}
            </div>
            {manualBatchSelection && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select required value={batchId} onChange={(e) => setBatchId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm">
                  <option value="">Selecione o lote...</option>
                  {productBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} • Saldo: {b.quantity} • Val:{" "}
                      {b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("pt-BR") : "N/A"} {b.isExpired ? "(VENCIDO)" : ""}
                    </option>
                  ))}
                </select>
                <input required value={manualBatchReason} onChange={(e) => setManualBatchReason(e.target.value)} placeholder="Justificativa obrigatória para seleção manual..." className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
              </div>
            )}
          </div>
        )}

        {(type === "DISCARD" || type === "ADJUSTMENT_OUT") && selectedProduct?.requiresBatch && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg bg-slate-50 p-3 border border-slate-200/70">
            <select required={type === "DISCARD"} value={batchId} onChange={(e) => setBatchId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm">
              <option value="">Selecione o lote...</option>
              {productBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber} • Saldo: {b.quantity} • {b.expiryState}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Observação / Justificativa (obrigatória para ajustes e descartes)..."
            className="flex-1 min-w-60 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={handleAddToQueue}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" /> Adicionar ao Romaneio
          </button>
          <button type="submit" className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Registrar Direto
          </button>
        </div>
      </form>

      {/* Fila Multi-itens (Romaneio) */}
      {queue.length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="text-sm font-bold text-emerald-950">
              Romaneio em Lote ({queue.length} item(ns) na fila — confirmação atômica)
            </div>
            <button
              onClick={handleCommitBatch}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCheck className="h-4 w-4" /> Confirmar Todos ({queue.length})
            </button>
          </div>
          <div className="divide-y divide-emerald-100 bg-white">
            {queue.map((item) => (
              <div key={item.localId} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <div>
                  <span className="font-mono text-xs font-bold text-slate-700 mr-2">{item.type}</span>
                  <span className="font-medium text-slate-900">{item.productName}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    {item.quantity} {item.unitCode} {item.batchNumber ? `• Lote ${item.batchNumber}` : ""}
                  </span>
                </div>
                <button
                  onClick={() => setQueue((prev) => prev.filter((q) => q.localId !== item.localId))}
                  className="text-rose-600 hover:text-rose-800 p-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Histórico Imutável */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase text-slate-500">
          Histórico Imutável de Movimentações (RNF009 / RF025 / RF035)
        </div>
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Produto</th>
              <th className="px-4 py-3">Qtd Informada → Principal</th>
              <th className="px-4 py-3">Lotes Alocados</th>
              <th className="px-4 py-3">Responsável</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {movements.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {new Date(m.createdAt).toLocaleString("pt-BR")}
                </td>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{m.type}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{m.product.name}</div>
                  {m.reason && <div className="text-xs text-slate-500">Motivo: {m.reason}</div>}
                </td>
                <td className="px-4 py-3 text-xs">
                  <div className="font-semibold text-slate-900">
                    {m.originalQuantity} {m.originalUnit} → {m.quantityMain} {m.product.mainUnit}
                  </div>
                  <div className="text-slate-500">Fator: {m.conversionFactorUsed}x</div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {m.allocations?.length > 0
                    ? m.allocations.map((a: any) => `${a.batch.batchNumber} (${a.quantityMain})`).join(", ")
                    : m.batch?.batchNumber ?? "—"}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  <div>Solic: {m.requestedBy.name}</div>
                  {m.confirmedBy && <div>Conf: {m.confirmedBy.name}</div>}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    label={m.status}
                    tone={m.status === "CONFIRMED" ? "emerald" : m.status === "REJECTED" ? "rose" : "amber"}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MovementsPage() {
  return (
    <Suspense fallback={<div className="text-sm text-slate-500">Carregando movimentações...</div>}>
      <MovementsContent />
    </Suspense>
  );
}
