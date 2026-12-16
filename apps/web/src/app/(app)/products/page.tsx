"use client";

import React, { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Scale, Tag, Download, ShoppingCart, ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { downloadCsv } from "@/lib/csv";
import { StatusBadge } from "@/components/StatusBadge";

function ProductsContent() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.PRODUCTS_MANAGE);
  const canCategories = hasPermission(PERMISSIONS.CATEGORIES_MANAGE);
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<"catalog" | "replenishment">(
    searchParams.get("tab") === "replenishment" ? "replenishment" : "catalog"
  );
  const [products, setProducts] = useState<any[]>([]);
  const [replenishment, setReplenishment] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form produto
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [mainUnit, setMainUnit] = useState("UN");
  const [minStock, setMinStock] = useState("10");
  const [costPrice, setCostPrice] = useState("0");
  const [requiresBatch, setRequiresBatch] = useState(false);
  const [requiresExpiry, setRequiresExpiry] = useState(false);

  // Form categoria
  const [catName, setCatName] = useState("");

  // Form unidade alternativa
  const [selectedProductForUnit, setSelectedProductForUnit] = useState<any | null>(null);
  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [factorToMain, setFactorToMain] = useState("10");

  const loadData = useCallback(async () => {
    try {
      const [prodRes, catRes, repRes] = await Promise.all([
        apiFetch<{ products: any[] }>(`/products?limit=100&search=${encodeURIComponent(search)}`),
        apiFetch<{ categories: any[] }>("/categories"),
        apiFetch<{ items: any[] }>("/products/replenishment"),
      ]);
      setProducts(prodRes.products);
      setCategories(catRes.categories);
      setReplenishment(repRes.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao carregar produtos");
    }
  }, [search]);

  useEffect(() => {
    const pTab = searchParams.get("tab");
    if (pTab === "replenishment") setTab("replenishment");
    else if (pTab === "catalog") setTab("catalog");
  }, [searchParams]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/products", {
        method: "POST",
        body: JSON.stringify({
          sku,
          barcode: barcode.trim() || null,
          name,
          categoryId: categoryId || null,
          mainUnit,
          minStock: Number(minStock),
          costPrice: Number(costPrice),
          requiresBatch: requiresExpiry ? true : requiresBatch,
          requiresExpiry,
        }),
      });
      setSku("");
      setBarcode("");
      setName("");
      setSuccess("Produto cadastrado com sucesso!");
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao cadastrar produto");
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/categories", {
        method: "POST",
        body: JSON.stringify({ name: catName }),
      });
      setCatName("");
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao criar categoria");
    }
  }

  async function handleAddUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProductForUnit) return;
    setError(null);
    try {
      await apiFetch(`/products/${selectedProductForUnit.id}/units`, {
        method: "POST",
        body: JSON.stringify({
          unitCode,
          unitName,
          factorToMain: Number(factorToMain),
        }),
      });
      setUnitCode("");
      setUnitName("");
      setSelectedProductForUnit(null);
      setSuccess("Unidade alternativa configurada!");
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao adicionar unidade");
    }
  }

  async function toggleArchive(prod: any) {
    try {
      await apiFetch(`/products/${prod.id}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: !prod.isActive }),
      });
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao alterar status do produto");
    }
  }

  function exportReplenishmentCsv() {
    downloadCsv(
      "sugestao-reposicao-sgei.csv",
      [
        "SKU",
        "EAN",
        "Produto",
        "Categoria",
        "Saldo Atual",
        "Estoque Minimo",
        "Consumo 30d",
        "Consumo Diario",
        "Cobertura (dias)",
        "Sugestao Compra",
        "Custo Estimado (R$)",
        "Ultimo Fornecedor",
        "Risco",
      ],
      replenishment.map((r) => [
        r.sku,
        r.barcode ?? "",
        r.name,
        r.categoryName ?? "",
        r.currentStock,
        r.minStock,
        r.totalOutbound30d,
        r.avgDailyConsumption,
        r.coverageDays ?? "Sem giro",
        r.suggestedOrderQty,
        r.estimatedOrderCost,
        r.lastSupplier?.name ?? "",
        r.riskLevel,
      ])
    );
  }

  const criticalCount = replenishment.filter((r) => r.needsReorder).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Produtos, EAN e Compra Inteligente</h1>
          <p className="text-sm text-slate-500">
            Cadastro com código de barras, fatores de conversão, ações rápidas e análise de reposição por giro.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              onClick={() => setTab("catalog")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                tab === "catalog" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Catálogo ({products.length})
            </button>
            <button
              onClick={() => setTab("replenishment")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                tab === "replenishment" ? "bg-emerald-600 text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Sugestão de Reposição ({criticalCount})
            </button>
          </div>

          {tab === "catalog" && (
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, SKU ou EAN..."
              className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          )}
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">{error}</div>}
      {success && <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{success}</div>}

      {tab === "replenishment" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-sm text-slate-600">
              Cálculo automático baseado no <strong>estoque mínimo</strong> e no <strong>giro de saídas dos últimos 30 dias</strong> (meta de cobertura: 30 dias).
            </div>
            <button
              onClick={exportReplenishmentCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" /> Exportar CSV
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3">Saldo / Mínimo</th>
                  <th className="px-4 py-3">Saídas (30d)</th>
                  <th className="px-4 py-3">Cobertura</th>
                  <th className="px-4 py-3">Sugestão de Compra</th>
                  <th className="px-4 py-3">Último Fornecedor</th>
                  <th className="px-4 py-3">Risco</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {replenishment.map((r) => (
                  <tr key={r.productId}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{r.name}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {r.sku} {r.barcode ? `• EAN ${r.barcode}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-bold text-slate-900">{r.currentStock}</span> / {r.minStock} {r.mainUnit}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.totalOutbound30d} {r.mainUnit} ({r.avgDailyConsumption}/dia)
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-800">
                      {r.coverageDays !== null ? `${r.coverageDays} dias` : "Sem saídas"}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.suggestedOrderQty > 0 ? (
                        <div>
                          <span className="font-bold text-emerald-700">
                            +{r.suggestedOrderQty} {r.mainUnit}
                          </span>
                          <div className="text-slate-500">
                            Est: R$ {Number(r.estimatedOrderCost).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Abastecido</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{r.lastSupplier?.name ?? "—"}</td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={
                          r.riskLevel === "OUT_OF_STOCK"
                            ? "Ruptura"
                            : r.riskLevel === "CRITICAL"
                              ? "Crítico"
                              : r.riskLevel === "LOW"
                                ? "Atenção"
                                : "Normal"
                        }
                        tone={
                          r.riskLevel === "OUT_OF_STOCK" || r.riskLevel === "CRITICAL"
                            ? "rose"
                            : r.riskLevel === "LOW"
                              ? "amber"
                              : "emerald"
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {canManage && (
              <form onSubmit={handleCreateProduct} className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Plus className="h-4 w-4 text-emerald-600" /> Novo Produto
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">SKU / Código</label>
                    <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="MED-002" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Código de Barras (EAN)</label>
                    <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="789..." className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600">Nome do Produto</label>
                    <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Paracetamol 750mg" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Categoria</label>
                    <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white">
                      <option value="">Sem categoria</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Unidade Principal</label>
                    <input required value={mainUnit} onChange={(e) => setMainUnit(e.target.value.toUpperCase())} placeholder="UN / COMP / ML" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Estoque Mínimo</label>
                    <input type="number" step="0.01" min="0" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Custo Unitário (R$)</label>
                    <input type="number" step="0.01" min="0" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-1">
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={requiresBatch || requiresExpiry} onChange={(e) => setRequiresBatch(e.target.checked)} className="rounded border-slate-300" />
                    Exige controle de lote (RF019)
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={requiresExpiry} onChange={(e) => { setRequiresExpiry(e.target.checked); if (e.target.checked) setRequiresBatch(true); }} className="rounded border-slate-300" />
                    Exige controle de validade (RF020)
                  </label>
                  <button type="submit" className="ml-auto rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                    Cadastrar Produto
                  </button>
                </div>
              </form>
            )}

            {canCategories && (
              <form onSubmit={handleCreateCategory} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Tag className="h-4 w-4 text-sky-600" /> Categorias (RF016)
                </h2>
                <div className="flex gap-2">
                  <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Nova categoria..." className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                  <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800">
                    Criar
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {categories.map((c) => (
                    <span key={c.id} className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                      {c.name} ({c._count?.products ?? 0})
                    </span>
                  ))}
                </div>
              </form>
            )}
          </div>

          {selectedProductForUnit && (
            <form onSubmit={handleAddUnit} className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Scale className="h-4 w-4 text-emerald-600" />
                  Nova Unidade Alternativa para {selectedProductForUnit.name} (Principal: {selectedProductForUnit.mainUnit})
                </h3>
                <button type="button" onClick={() => setSelectedProductForUnit(null)} className="text-xs text-slate-500 hover:underline">
                  Cancelar
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <input required value={unitCode} onChange={(e) => setUnitCode(e.target.value.toUpperCase())} placeholder="Código (ex: CX12)" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
                <input required value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Descrição (ex: Caixa c/ 12)" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
                <input required type="number" step="0.0001" min="0.0001" value={factorToMain} onChange={(e) => setFactorToMain(e.target.value)} placeholder="Fator para principal" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
                <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">
                  Salvar Conversão
                </button>
              </div>
            </form>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">SKU / EAN / Produto</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Saldo Atual</th>
                  <th className="px-4 py-3">Controles</th>
                  <th className="px-4 py-3">Conversões</th>
                  <th className="px-4 py-3 text-right">Ações Rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => {
                  const low = p.currentStock <= p.minStock;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-xs font-mono text-slate-500">
                          {p.sku} {p.barcode ? `• EAN: ${p.barcode}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{p.category?.name ?? "—"}</td>
                      <td className="px-4 py-3">
                        <span className={`font-semibold ${low ? "text-rose-600" : "text-slate-900"}`}>
                          {p.currentStock} {p.mainUnit}
                        </span>
                        <div className="text-[11px] text-slate-400">Mín: {p.minStock}</div>
                      </td>
                      <td className="px-4 py-3 space-x-1">
                        {p.requiresBatch && <StatusBadge label="Lote" tone="sky" />}
                        {p.requiresExpiry && <StatusBadge label="Validade" tone="amber" />}
                        {!p.requiresBatch && !p.requiresExpiry && <StatusBadge label="Simples" tone="slate" />}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {p.unitConversions?.length > 0
                          ? p.unitConversions.map((u: any) => `1 ${u.unitCode} = ${u.factorToMain} ${p.mainUnit}`).join(" | ")
                          : `Somente ${p.mainUnit}`}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/movements?productId=${p.id}&type=INBOUND`}
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                          >
                            <ArrowDownCircle className="h-3 w-3" /> Entrada
                          </Link>
                          <Link
                            href={`/movements?productId=${p.id}&type=OUTBOUND`}
                            className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
                          >
                            <ArrowUpCircle className="h-3 w-3" /> Saída
                          </Link>
                          {canManage && (
                            <>
                              <button onClick={() => setSelectedProductForUnit(p)} className="text-xs font-medium text-emerald-600 hover:underline">
                                +Unid
                              </button>
                              <button onClick={() => toggleArchive(p)} className="text-xs font-medium text-slate-500 hover:underline">
                                {p.isActive ? "Inativar" : "Reativar"}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="text-sm text-slate-500">Carregando produtos...</div>}>
      <ProductsContent />
    </Suspense>
  );
}
