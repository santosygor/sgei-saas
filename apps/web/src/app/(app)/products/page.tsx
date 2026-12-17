"use client";

import React, { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Scale, Tag, Download, ShoppingCart, ArrowDownCircle, ArrowUpCircle, FileSpreadsheet, Upload, Pill, RefreshCw, Beer } from "lucide-react";
import { PERMISSIONS, parseProductsCsv, ParsedCsvProductRow, CsvParseIssue } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { downloadCsv } from "@/lib/csv";
import { StatusBadge } from "@/components/StatusBadge";

function ProductsContent() {
  const { user, hasPermission } = useAuth();
  const segment = user?.companySegment ?? "GENERAL";
  const canManage = hasPermission(PERMISSIONS.PRODUCTS_MANAGE);
  const canCategories = hasPermission(PERMISSIONS.CATEGORIES_MANAGE);
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<"catalog" | "replenishment" | "import" | "anvisa" | "beverages">(
    searchParams.get("tab") === "replenishment"
      ? "replenishment"
      : searchParams.get("tab") === "import"
        ? "import"
        : searchParams.get("tab") === "anvisa"
          ? "anvisa"
          : searchParams.get("tab") === "beverages"
            ? "beverages"
            : "catalog"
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
  const [requiresBatch, setRequiresBatch] = useState(
    segment === "PHARMACY" || segment === "BEVERAGE_LOGISTICS"
  );
  const [requiresExpiry, setRequiresExpiry] = useState(
    segment === "PHARMACY" || segment === "BEVERAGE_LOGISTICS"
  );

  // Form categoria
  const [catName, setCatName] = useState("");

  // Form unidade alternativa
  const [selectedProductForUnit, setSelectedProductForUnit] = useState<any | null>(null);
  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [factorToMain, setFactorToMain] = useState("10");

  // Estado do Importador CSV
  const [csvRaw, setCsvRaw] = useState("");
  const [parsedRows, setParsedRows] = useState<ParsedCsvProductRow[]>([]);
  const [parseIssues, setParseIssues] = useState<CsvParseIssue[]>([]);
  const [onConflict, setOnConflict] = useState<"SKIP" | "UPDATE">("SKIP");
  const [importing, setImporting] = useState(false);

  // Estado da Base ANVISA / CMED
  const [anvisaQuery, setAnvisaQuery] = useState("");
  const [anvisaMeds, setAnvisaMeds] = useState<any[]>([]);
  const [anvisaMeta, setAnvisaMeta] = useState<{ totalInCatalog: number; lastSync: any }>({
    totalInCatalog: 0,
    lastSync: null,
  });
  const [selectedMedIds, setSelectedMedIds] = useState<string[]>([]);
  const [anvisaUnit, setAnvisaUnit] = useState("CX");
  const [anvisaMinStock, setAnvisaMinStock] = useState("5");
  const [syncingAnvisa, setSyncingAnvisa] = useState(false);
  const [loadingAnvisa, setLoadingAnvisa] = useState(false);

  // Estado do Catálogo Bebidas / GTIN (Open Food Facts)
  const [bevQuery, setBevQuery] = useState("");
  const [beverages, setBeverages] = useState<any[]>([]);
  const [bevTotalInCatalog, setBevTotalInCatalog] = useState(0);
  const [selectedBevIds, setSelectedBevIds] = useState<string[]>([]);
  const [bevUnit, setBevUnit] = useState("UN");
  const [bevMinStock, setBevMinStock] = useState("12");
  const [syncingBev, setSyncingBev] = useState(false);
  const [loadingBev, setLoadingBev] = useState(false);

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

  const loadAnvisaCatalog = useCallback(async (q = anvisaQuery) => {
    setLoadingAnvisa(true);
    try {
      const res = await apiFetch<{
        medications: any[];
        meta: { totalInCatalog: number; lastSync: any };
      }>(`/medications/catalog?limit=30&q=${encodeURIComponent(q)}`);
      setAnvisaMeds(res.medications);
      setAnvisaMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao consultar base ANVISA/CMED");
    } finally {
      setLoadingAnvisa(false);
    }
  }, [anvisaQuery]);

  const loadBeverageCatalog = useCallback(async (q = bevQuery) => {
    setLoadingBev(true);
    try {
      const res = await apiFetch<{
        beverages: any[];
        meta: { totalInCatalog: number };
      }>(`/beverages/catalog?limit=30&q=${encodeURIComponent(q)}`);
      setBeverages(res.beverages);
      setBevTotalInCatalog(res.meta.totalInCatalog);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao consultar catálogo de bebidas");
    } finally {
      setLoadingBev(false);
    }
  }, [bevQuery]);

  useEffect(() => {
    const pTab = searchParams.get("tab");
    if (pTab === "replenishment") setTab("replenishment");
    else if (pTab === "import") setTab("import");
    else if (pTab === "anvisa") setTab("anvisa");
    else if (pTab === "beverages") setTab("beverages");
    else if (pTab === "catalog") setTab("catalog");
  }, [searchParams]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (tab === "anvisa") {
      loadAnvisaCatalog();
    } else if (tab === "beverages") {
      loadBeverageCatalog();
    }
  }, [tab, loadAnvisaCatalog, loadBeverageCatalog]);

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

  function handleCsvTextChange(text: string) {
    setCsvRaw(text);
    if (!text.trim()) {
      setParsedRows([]);
      setParseIssues([]);
      return;
    }
    const result = parseProductsCsv(text);
    setParsedRows(result.rows);
    setParseIssues(result.issues);
  }

  function handleCsvFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleCsvTextChange(String(reader.result ?? ""));
    };
    reader.readAsText(file, "UTF-8");
  }

  function downloadTemplateCsv() {
    downloadCsv(
      "modelo-importacao-sgei.csv",
      [
        "SKU",
        "EAN",
        "Nome",
        "Categoria",
        "Unidade",
        "Estoque Minimo",
        "Custo",
        "Controla Lote",
        "Controla Validade",
        "Saldo Inicial",
        "Numero Lote",
        "Data Validade",
      ],
      [
        ["MED-101", "7891112223334", "Amoxicilina 500mg c/ 21", "Medicamentos", "CX", "15", "18,90", "Sim", "Sim", "40", "L-AMX-26", "31/12/2027"],
        ["HIG-202", "7894445556667", "Escova Dental Macia", "Higiene e Cuidados", "UN", "20", "6,50", "Nao", "Nao", "50", "", ""],
      ]
    );
  }

  async function handleConfirmImport() {
    if (parsedRows.length === 0) return;
    setError(null);
    setSuccess(null);
    setImporting(true);
    try {
      const res = await apiFetch<{
        summary: { created: number; updated: number; skipped: number; movementsCreated: number };
      }>("/products/import", {
        method: "POST",
        body: JSON.stringify({
          onConflict,
          items: parsedRows.map(({ lineNumber: _ln, ...rest }) => rest),
        }),
      });
      const s = res.summary;
      setSuccess(
        `Importação concluída: ${s.created} criado(s), ${s.updated} atualizado(s), ${s.skipped} ignorado(s) e ${s.movementsCreated} entrada(s) inicial(is) registrada(s).`
      );
      setCsvRaw("");
      setParsedRows([]);
      setParseIssues([]);
      setTab("catalog");
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao importar planilha");
    } finally {
      setImporting(false);
    }
  }

  async function handleSyncAnvisa() {
    setError(null);
    setSuccess(null);
    setSyncingAnvisa(true);
    try {
      const res = await apiFetch<{ message: string }>("/medications/sync", { method: "POST" });
      setSuccess(res.message);
      await loadAnvisaCatalog();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao sincronizar base oficial da ANVISA");
    } finally {
      setSyncingAnvisa(false);
    }
  }

  async function handleImportAnvisaMeds(ids: string[]) {
    if (ids.length === 0) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ summary: { imported: number; skipped: number } }>(
        "/medications/import-to-stock",
        {
          method: "POST",
          body: JSON.stringify({
            medicationIds: ids,
            mainUnit: anvisaUnit || "CX",
            minStock: Number(anvisaMinStock) || 0,
          }),
        }
      );
      setSelectedMedIds([]);
      setSuccess(
        `Importação ANVISA concluída: ${res.summary.imported} medicamento(s) adicionado(s) ao estoque (${res.summary.skipped} já existiam).`
      );
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao importar medicamentos");
    }
  }

  async function handleSyncBeverages(customQuery?: string) {
    setError(null);
    setSuccess(null);
    setSyncingBev(true);
    try {
      const res = await apiFetch<{ message: string }>("/beverages/sync", {
        method: "POST",
        body: JSON.stringify(customQuery ? { query: customQuery } : {}),
      });
      setSuccess(res.message);
      await loadBeverageCatalog();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao sincronizar Open Food Facts");
    } finally {
      setSyncingBev(false);
    }
  }

  async function handleImportBeverages(ids: string[]) {
    if (ids.length === 0) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ summary: { imported: number; skipped: number } }>(
        "/beverages/import-to-stock",
        {
          method: "POST",
          body: JSON.stringify({
            beverageIds: ids,
            mainUnit: bevUnit || "UN",
            minStock: Number(bevMinStock) || 0,
          }),
        }
      );
      setSelectedBevIds([]);
      setSuccess(
        `Importação de bebidas concluída: ${res.summary.imported} item(ns) adicionado(s) ao estoque (${res.summary.skipped} já existiam).`
      );
      loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao importar bebidas");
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
            {canManage && (
              <button
                onClick={() => setTab("import")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === "import" ? "bg-emerald-600 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Importar CSV
              </button>
            )}
            {segment === "PHARMACY" && (
              <button
                onClick={() => setTab("anvisa")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === "anvisa" ? "bg-emerald-600 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Pill className="h-3.5 w-3.5" />
                Base ANVISA / CMED
              </button>
            )}
            {segment === "BEVERAGE_LOGISTICS" && (
              <button
                onClick={() => setTab("beverages")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === "beverages" ? "bg-amber-600 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Beer className="h-3.5 w-3.5" />
                Catálogo Bebidas / GTIN
              </button>
            )}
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

      {tab === "beverages" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Beer className="h-5 w-5 text-amber-600" />
                  Catálogo Aberto de Bebidas & GTIN (Open Food Facts)
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {bevTotalInCatalog > 0
                    ? `${bevTotalInCatalog.toLocaleString("pt-BR")} bebidas em cache local. Bipar um EAN novo consulta o Open Food Facts automaticamente.`
                    : "Sincronize as marcas iniciais da Ambev/bebidas ou busque um termo para popular o catálogo de referência."}
                </p>
              </div>
              {canManage && (
                <button
                  type="button"
                  disabled={syncingBev}
                  onClick={() => handleSyncBeverages()}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 transition"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingBev ? "animate-spin" : ""}`} />
                  {syncingBev ? "Sincronizando Ambev/Bebidas..." : "Sincronizar Portfólio Ambev / Bebidas"}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 min-w-64 gap-2">
                <input
                  type="search"
                  value={bevQuery}
                  onChange={(e) => setBevQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      loadBeverageCatalog(bevQuery);
                    }
                  }}
                  placeholder="Bipar EAN (ex: 7891149010509) ou buscar marca/produto (Brahma, Skol, Corona)..."
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => loadBeverageCatalog(bevQuery)}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Buscar
                </button>
                {canManage && bevQuery.trim().length >= 2 && (
                  <button
                    type="button"
                    disabled={syncingBev}
                    onClick={() => handleSyncBeverages(bevQuery)}
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Buscar Online
                  </button>
                )}
              </div>

              {canManage && selectedBevIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={bevUnit}
                    onChange={(e) => setBevUnit(e.target.value.toUpperCase())}
                    placeholder="Unid"
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min="0"
                    value={bevMinStock}
                    onChange={(e) => setBevMinStock(e.target.value)}
                    placeholder="Mín"
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleImportBeverages(selectedBevIds)}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Importar Selecionados ({selectedBevIds.length})
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                <tr>
                  {canManage && <th className="px-3 py-3 w-8"></th>}
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3">Marca / Volume</th>
                  <th className="px-4 py-3">EAN / GTIN</th>
                  <th className="px-4 py-3">Categoria</th>
                  {canManage && <th className="px-4 py-3 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingBev ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      Consultando catálogo de bebidas...
                    </td>
                  </tr>
                ) : beverages.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      Nenhuma bebida localizada para esta busca. Clique em &ldquo;Sincronizar Portfólio Ambev / Bebidas&rdquo; ou em &ldquo;Buscar Online&rdquo;.
                    </td>
                  </tr>
                ) : (
                  beverages.map((b) => {
                    const checked = selectedBevIds.includes(b.id);
                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        {canManage && (
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedBevIds((prev) =>
                                  e.target.checked
                                    ? [...prev, b.id]
                                    : prev.filter((id) => id !== b.id)
                                )
                              }
                            />
                          </td>
                        )}
                        <td className="px-4 py-3 font-semibold text-slate-900">{b.productName}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {[b.brand, b.quantityText].filter(Boolean).join(" • ") || "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">{b.barcode}</td>
                        <td className="px-4 py-3 text-slate-600">{b.category ?? "Bebidas"}</td>
                        {canManage && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleImportBeverages([b.id])}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              + Importar
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "anvisa" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Pill className="h-5 w-5 text-emerald-600" />
                  Catálogo Oficial de Medicamentos (ANVISA / CMED)
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {anvisaMeta.totalInCatalog > 0 ? (
                    <>
                      <strong>{anvisaMeta.totalInCatalog.toLocaleString("pt-BR")}</strong> apresentações indexadas • Última sincronização:{" "}
                      {anvisaMeta.lastSync
                        ? new Date(anvisaMeta.lastSync.syncedAt).toLocaleString("pt-BR")
                        : "—"}
                    </>
                  ) : (
                    "Base ainda não sincronizada. Clique no botão ao lado para baixar a tabela oficial atualizada da ANVISA/CMED."
                  )}
                </p>
              </div>
              {canManage && (
                <button
                  type="button"
                  disabled={syncingAnvisa}
                  onClick={handleSyncAnvisa}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingAnvisa ? "animate-spin" : ""}`} />
                  {syncingAnvisa ? "Sincronizando base oficial..." : "Sincronizar Base Oficial ANVISA/CMED"}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 min-w-64 gap-2">
                <input
                  type="search"
                  value={anvisaQuery}
                  onChange={(e) => setAnvisaQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      loadAnvisaCatalog(anvisaQuery);
                    }
                  }}
                  placeholder="Buscar por EAN, nome comercial, substância, laboratório ou registro..."
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => loadAnvisaCatalog(anvisaQuery)}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Buscar
                </button>
              </div>

              {canManage && selectedMedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={anvisaUnit}
                    onChange={(e) => setAnvisaUnit(e.target.value.toUpperCase())}
                    placeholder="Unid"
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    title="Unidade padrão"
                  />
                  <input
                    type="number"
                    min="0"
                    value={anvisaMinStock}
                    onChange={(e) => setAnvisaMinStock(e.target.value)}
                    placeholder="Mín"
                    className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    title="Estoque mínimo padrão"
                  />
                  <button
                    type="button"
                    onClick={() => handleImportAnvisaMeds(selectedMedIds)}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Importar Selecionados ({selectedMedIds.length})
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                <tr>
                  {canManage && <th className="px-3 py-3 w-8"></th>}
                  <th className="px-4 py-3">Medicamento / Apresentação</th>
                  <th className="px-4 py-3">Princípio Ativo / Laboratório</th>
                  <th className="px-4 py-3">EAN / Reg. ANVISA</th>
                  <th className="px-4 py-3">PF / PMC (18%)</th>
                  <th className="px-4 py-3">Tarja</th>
                  {canManage && <th className="px-4 py-3 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingAnvisa ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      Consultando catálogo ANVISA/CMED...
                    </td>
                  </tr>
                ) : anvisaMeds.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      {anvisaMeta.totalInCatalog === 0
                        ? "Clique em 'Sincronizar Base Oficial ANVISA/CMED' acima para baixar os medicamentos atualizados."
                        : "Nenhum medicamento encontrado para a busca informada."}
                    </td>
                  </tr>
                ) : (
                  anvisaMeds.map((m) => {
                    const checked = selectedMedIds.includes(m.id);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        {canManage && (
                          <td className="px-3 py-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedMedIds((prev) =>
                                  e.target.checked
                                    ? [...prev, m.id]
                                    : prev.filter((id) => id !== m.id)
                                )
                              }
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{m.productName}</div>
                          <div className="text-slate-500">{m.presentation}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{m.substance}</div>
                          <div className="text-slate-500">{m.laboratory}</div>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <div>{m.ean1 ?? m.ean2 ?? m.ean3 ?? "Sem EAN"}</div>
                          <div className="text-slate-400">Reg: {m.registroAnvisa}</div>
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <div>PF: {m.pf18 !== null ? `R$ ${m.pf18.toFixed(2)}` : "—"}</div>
                          <div className="text-slate-500">
                            PMC: {m.pmc18 !== null ? `R$ ${m.pmc18.toFixed(2)}` : "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            label={m.tarja || m.productType || "Padrão"}
                            tone={m.tarja?.includes("Preta") ? "rose" : m.tarja?.includes("Vermelha") ? "amber" : "slate"}
                          />
                        </td>
                        {canManage && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleImportAnvisaMeds([m.id])}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              + Importar
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "import" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                  Importação em Massa de Catálogo e Saldo Inicial
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Suba uma planilha <code>.csv</code> (separada por <code>;</code> ou <code>,</code>). Categorias novas são criadas automaticamente e produtos novos com saldo inicial geram entrada auditada (<code>INBOUND</code>).
                </p>
              </div>
              <button
                type="button"
                onClick={downloadTemplateCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
              >
                <Download className="h-3.5 w-3.5" /> Baixar Planilha Modelo (.csv)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/30 transition">
                <Upload className="h-6 w-6 text-emerald-600 mb-2" />
                <span className="text-sm font-semibold text-slate-800">
                  Selecionar arquivo .csv do computador
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Compatível com exportação do Excel (UTF-8 / ponto-e-vírgula)
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileUpload}
                  className="hidden"
                />
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Ou cole o conteúdo CSV diretamente aqui:
                </label>
                <textarea
                  rows={4}
                  value={csvRaw}
                  onChange={(e) => handleCsvTextChange(e.target.value)}
                  placeholder="SKU;EAN;Nome;Categoria;Unidade;Estoque Minimo;Custo;Controla Lote;Controla Validade;Saldo Inicial;Numero Lote;Data Validade"
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>

            {parseIssues.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-1">
                <div className="font-bold">Linhas com inconsistência ({parseIssues.length}):</div>
                {parseIssues.map((iss, i) => (
                  <div key={i}>
                    • Linha {iss.lineNumber}: {iss.message}
                  </div>
                ))}
              </div>
            )}

            {parsedRows.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-slate-700">
                    {parsedRows.length} produto(s) pronto(s) para importar
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={onConflict}
                      onChange={(e) => setOnConflict(e.target.value as "SKIP" | "UPDATE")}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                    >
                      <option value="SKIP">Se SKU já existir: Pular</option>
                      <option value="UPDATE">Se SKU já existir: Atualizar cadastro</option>
                    </select>
                    <button
                      type="button"
                      disabled={importing || parseIssues.length > 0}
                      onClick={handleConfirmImport}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                    >
                      {importing
                        ? "Importando..."
                        : `Confirmar Importação (${parsedRows.length})`}
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Linha</th>
                        <th className="px-3 py-2">SKU / EAN</th>
                        <th className="px-3 py-2">Produto</th>
                        <th className="px-3 py-2">Categoria</th>
                        <th className="px-3 py-2">Unid / Custo</th>
                        <th className="px-3 py-2">Lote / Validade</th>
                        <th className="px-3 py-2">Saldo Inicial</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedRows.slice(0, 50).map((r) => (
                        <tr key={r.lineNumber}>
                          <td className="px-3 py-2 text-slate-500">#{r.lineNumber}</td>
                          <td className="px-3 py-2 font-mono">
                            <div className="font-semibold text-slate-800">{r.sku}</div>
                            {r.barcode && <div className="text-slate-500">{r.barcode}</div>}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                          <td className="px-3 py-2 text-slate-600">{r.category ?? "—"}</td>
                          <td className="px-3 py-2 tabular-nums">
                            {r.mainUnit} • R$ {r.costPrice.toFixed(2)}
                          </td>
                          <td className="px-3 py-2">
                            {r.requiresBatch
                              ? `${r.batchNumber ?? "Lote obr."} ${r.expiryDate ? `• ${r.expiryDate}` : ""}`
                              : "Simples"}
                          </td>
                          <td className="px-3 py-2 font-semibold tabular-nums text-emerald-700">
                            {r.initialStock} {r.mainUnit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : tab === "replenishment" ? (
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
