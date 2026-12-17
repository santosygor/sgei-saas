"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { FileCode2, Upload, CheckCircle2, AlertTriangle, Sparkles } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { StatusBadge } from "@/components/StatusBadge";

const SAMPLE_PHARMACY_XML = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe>
    <infNFe Id="NFe35261244555666000122550010000881231000881234" versao="4.00">
      <ide><nNF>88123</nNF><serie>1</serie><dhEmi>2026-12-16T09:00:00-03:00</dhEmi></ide>
      <emit>
        <CNPJ>44555666000122</CNPJ>
        <xNome>Distribuidora MedSul</xNome>
        <enderEmit><xLgr>Av. Brasil</xLgr><nro>1500</nro><xBairro>Centro</xBairro><xMun>São Paulo</xMun><UF>SP</UF></enderEmit>
      </emit>
      <det nItem="1">
        <prod>
          <cProd>MED-001</cProd><cEAN>7891234567890</cEAN>
          <xProd>Dipirona Sódica 500mg Caixa c/10</xProd><NCM>30049099</NCM>
          <uCom>CX10</uCom><qCom>4.0000</qCom><vUnCom>4.8000</vUnCom><vProd>19.20</vProd>
          <rastro><nLote>LOTE-NFE-2026</nLote><qLote>4.000</qLote><dVal>2028-06-30</dVal></rastro>
        </prod>
      </det>
      <det nItem="2">
        <prod>
          <cProd>7891106000956</cProd><cEAN>7891106000956</cEAN>
          <xProd>Baycuten N Creme 40g</xProd><NCM>30043290</NCM>
          <uCom>UN</uCom><qCom>12.0000</qCom><vUnCom>33.4600</vUnCom><vProd>401.52</vProd>
          <rastro><nLote>BAY-2026-Z</nLote><qLote>12.000</qLote><dVal>2028-11-15</dVal></rastro>
        </prod>
      </det>
    </infNFe>
  </NFe>
</nfeProc>`;

const SAMPLE_BEVERAGE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe>
    <infNFe Id="NFe35261207526557000100550010000554011000554019" versao="4.00">
      <ide><nNF>55401</nNF><serie>2</serie><dhEmi>2026-12-16T14:20:00-03:00</dhEmi></ide>
      <emit>
        <CNPJ>07526557000100</CNPJ>
        <xNome>Ambev S.A. - Filial Logistica</xNome>
        <enderEmit><xLgr>Rod. Anhanguera</xLgr><nro>Km 48</nro><xBairro>Distrito Industrial</xBairro><xMun>Jundiaí</xMun><UF>SP</UF></enderEmit>
      </emit>
      <det nItem="1">
        <prod>
          <cProd>AMBEV-BR350</cProd><cEAN>7891149010509</cEAN>
          <xProd>Cerveja Brahma Chopp Lata 350ml Fardo c/12</xProd><NCM>22030000</NCM>
          <uCom>FD12</uCom><qCom>20.0000</qCom><vUnCom>38.4000</vUnCom><vProd>768.00</vProd>
          <rastro><nLote>LOT-BR-091</nLote><qLote>20.000</qLote><dVal>2027-08-20</dVal></rastro>
        </prod>
      </det>
    </infNFe>
  </NFe>
</nfeProc>`;

interface EditableItem {
  itemNumber: number;
  supplierCode: string;
  ean: string | null;
  name: string;
  xmlUnit: string;
  quantity: number;
  unitCostXml: number;
  action: "LINK_EXISTING" | "CREATE_NEW" | "SKIP";
  productId: string;
  sku: string;
  newName: string;
  category: string;
  mainUnit: string;
  conversionFactor: number;
  requiresBatch: boolean;
  requiresExpiry: boolean;
  attributes: Record<string, unknown> | null;
  catalogSuggestion: any;
  batchNumber: string;
  expiryDate: string;
  batches: Array<{ batchNumber: string; expiryDate: string | null; quantity: number }>;
}

export default function NfeImportPage() {
  const { user, hasPermission } = useAuth();
  const canCreateProd = hasPermission(PERMISSIONS.PRODUCTS_MANAGE);

  const [products, setProducts] = useState<any[]>([]);
  const [xmlText, setXmlText] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [items, setItems] = useState<EditableItem[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<any>(null);

  useEffect(() => {
    apiFetch<{ products: any[] }>("/products?limit=100")
      .then((res) => setProducts(res.products))
      .catch(() => {});
  }, []);

  async function runPreview(xml: string) {
    setError(null);
    setSummary(null);
    setLoadingPreview(true);
    try {
      const res = await apiFetch<any>("/nfe/preview", {
        method: "POST",
        body: JSON.stringify({ xmlContent: xml }),
      });
      setPreview(res);

      const mapped: EditableItem[] = res.items.map((it: any) => {
        const firstBatch = it.batches?.[0];
        const canCreate = canCreateProd;
        const action =
          it.matchedProduct
            ? "LINK_EXISTING"
            : canCreate
              ? "CREATE_NEW"
              : "SKIP";

        return {
          itemNumber: it.itemNumber,
          supplierCode: it.supplierCode,
          ean: it.ean,
          name: it.name,
          xmlUnit: it.unit,
          quantity: it.quantity,
          unitCostXml: it.unitCost,
          action,
          productId: it.matchedProduct?.id ?? "",
          sku: it.ean ?? it.supplierCode,
          newName: it.catalogSuggestion?.name ?? it.name,
          category:
            it.catalogSuggestion?.category ??
            (user?.companySegment === "BEVERAGE_LOGISTICS" ? "Bebidas" : "Geral"),
          mainUnit: it.suggestedMainUnit,
          conversionFactor: it.suggestedConversionFactor ?? 1,
          requiresBatch: it.requiresBatchDefault,
          requiresExpiry: it.requiresExpiryDefault,
          attributes: it.catalogSuggestion?.attributes ?? null,
          catalogSuggestion: it.catalogSuggestion,
          batchNumber: firstBatch?.batchNumber ?? "",
          expiryDate: firstBatch?.expiryDate ?? "",
          batches: it.batches ?? [],
        };
      });
      setItems(mapped);
    } catch (err) {
      setPreview(null);
      setItems([]);
      setError(err instanceof ApiError ? err.message : "Erro ao processar XML da NF-e");
    } finally {
      setLoadingPreview(false);
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      setXmlText(content);
      runPreview(content);
    };
    reader.readAsText(file, "UTF-8");
  }

  function updateItem(idx: number, patch: Partial<EditableItem>) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  async function handleCommit() {
    if (!preview) return;
    setError(null);
    setSummary(null);
    setCommitting(true);

    try {
      const payload = {
        accessKey: preview.invoice.accessKey,
        nfeNumber: preview.invoice.number,
        nfeSeries: preview.invoice.series,
        supplier: {
          existingSupplierId: preview.supplier.matchedSupplierId,
          name: preview.supplier.name,
          document: preview.supplier.document,
          email: preview.supplier.email,
          phone: preview.supplier.phone,
          address: preview.supplier.address,
        },
        items: items.map((it) => {
          const batchesPayload =
            it.batches.length > 1
              ? it.batches
              : it.batchNumber || it.expiryDate
                ? [
                    {
                      batchNumber: it.batchNumber || null,
                      expiryDate: it.expiryDate || null,
                      quantity: it.quantity,
                    },
                  ]
                : [];

          return {
            action: it.action,
            productId: it.action === "LINK_EXISTING" ? it.productId || null : null,
            newProduct:
              it.action === "CREATE_NEW"
                ? {
                    sku: it.sku,
                    barcode: it.ean,
                    name: it.newName,
                    category: it.category || null,
                    mainUnit: it.mainUnit,
                    minStock: 5,
                    requiresBatch: it.requiresBatch,
                    requiresExpiry: it.requiresExpiry,
                    attributes: it.attributes,
                  }
                : null,
            xmlUnit: it.xmlUnit,
            conversionFactor: Number(it.conversionFactor) || 1,
            quantity: it.quantity,
            unitCostXml: it.unitCostXml,
            batches: batchesPayload,
          };
        }),
      };

      const res = await apiFetch<{ summary: any }>("/nfe/import", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setSummary(res.summary);
      setPreview(null);
      setItems([]);
      setXmlText("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao efetivar entrada da NF-e");
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Importador de XML da NF-e</h1>
          <p className="text-sm text-slate-500">
            Lê automaticamente fornecedor, itens, EAN, lotes (&lt;rastro&gt;), validades e conversão de caixas/fardos.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setXmlText(SAMPLE_PHARMACY_XML);
              runPreview(SAMPLE_PHARMACY_XML);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            <Sparkles className="h-3.5 w-3.5" /> Exemplo NF-e Farmácia
          </button>
          <button
            type="button"
            onClick={() => {
              setXmlText(SAMPLE_BEVERAGE_XML);
              runPreview(SAMPLE_BEVERAGE_XML);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            <Sparkles className="h-3.5 w-3.5" /> Exemplo NF-e Ambev
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      {summary && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900 space-y-2">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Entrada da NF-e efetivada com sucesso!
          </div>
          <p className="text-xs">
            {summary.productsCreated} produto(s) novo(s) cadastrado(s) •{" "}
            {summary.movementsCreated} movimentação(ões) de entrada registrada(s).
          </p>
          <div className="pt-1 flex gap-3">
            <Link href="/movements" className="text-xs font-semibold text-emerald-700 underline">
              Ver histórico de movimentações
            </Link>
            <Link href="/batches" className="text-xs font-semibold text-emerald-700 underline">
              Conferir lotes e validades
            </Link>
          </div>
        </div>
      )}

      {/* Upload */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/30 transition">
            <Upload className="h-6 w-6 text-emerald-600 mb-2" />
            <span className="text-sm font-semibold text-slate-800">
              Selecionar arquivo .xml da NF-e
            </span>
            <span className="mt-1 text-xs text-slate-500">
              Padrão SEFAZ 4.00 (&lt;nfeProc&gt; ou &lt;NFe&gt;)
            </span>
            <input type="file" accept=".xml,text/xml" onChange={handleFileUpload} className="hidden" />
          </label>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600">
              Ou cole o XML diretamente aqui:
            </label>
            <textarea
              rows={4}
              value={xmlText}
              onChange={(e) => setXmlText(e.target.value)}
              placeholder="<nfeProc>...</nfeProc>"
              className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono"
            />
            <button
              type="button"
              disabled={loadingPreview || !xmlText.trim()}
              onClick={() => runPreview(xmlText)}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {loadingPreview ? "Analisando XML..." : "Ler XML e Conferir Itens"}
            </button>
          </div>
        </div>
      </div>

      {/* Conferência da Nota */}
      {preview && (
        <div className="space-y-4">
          {preview.alreadyImported && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm font-semibold text-rose-800">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
              Atenção: esta chave de acesso de NF-e já foi importada anteriormente nesta empresa e será bloqueada contra duplicidade.
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
              <div className="text-xs font-bold uppercase text-slate-400">Nota Fiscal</div>
              <div className="text-base font-bold text-slate-900">
                NF-e nº {preview.invoice.number} {preview.invoice.series ? `(Série ${preview.invoice.series})` : ""}
              </div>
              <div className="text-xs font-mono text-slate-500 break-all">
                Chave: {preview.invoice.accessKey ?? "Não informada"}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-400">Fornecedor (&lt;emit&gt;)</span>
                <StatusBadge
                  label={preview.supplier.matchedSupplierId ? "Já cadastrado" : "Será cadastrado"}
                  tone={preview.supplier.matchedSupplierId ? "emerald" : "sky"}
                />
              </div>
              <div className="text-base font-bold text-slate-900">{preview.supplier.name}</div>
              <div className="text-xs text-slate-500">
                {preview.supplier.document ?? "Sem CNPJ"} • {preview.supplier.address ?? "—"}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileCode2 className="h-4 w-4 text-emerald-600" />
                Conferência dos Itens ({items.length})
              </div>
              <button
                type="button"
                disabled={committing || preview.alreadyImported}
                onClick={handleCommit}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {committing ? "Efetivando entrada..." : "Confirmar Entrada da NF-e"}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Item XML / EAN</th>
                    <th className="px-4 py-3">Destino no SGEI</th>
                    <th className="px-4 py-3">Qtd XML × Fator</th>
                    <th className="px-4 py-3">Lote & Validade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it, idx) => (
                    <tr key={it.itemNumber} className="align-top">
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-semibold text-slate-900">{it.name}</div>
                        <div className="mt-0.5 font-mono text-slate-500">
                          Cód: {it.supplierCode} • EAN: {it.ean ?? "Sem GTIN"}
                        </div>
                        <div className="mt-0.5 text-slate-600 tabular-nums">
                          Nota: {it.quantity} {it.xmlUnit} × R$ {it.unitCostXml.toFixed(2)}
                        </div>
                        {it.catalogSuggestion && (
                          <div className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            Match {it.catalogSuggestion.source}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 space-y-2 min-w-64">
                        <select
                          value={it.action}
                          onChange={(e) => updateItem(idx, { action: e.target.value as any })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
                        >
                          <option value="LINK_EXISTING">Vincular a produto existente</option>
                          {canCreateProd && <option value="CREATE_NEW">Cadastrar como novo produto</option>}
                          <option value="SKIP">Ignorar item</option>
                        </select>

                        {it.action === "LINK_EXISTING" && (
                          <select
                            value={it.productId}
                            onChange={(e) => {
                              const p = products.find((x) => x.id === e.target.value);
                              updateItem(idx, {
                                productId: e.target.value,
                                mainUnit: p?.mainUnit ?? it.mainUnit,
                                requiresBatch: p?.requiresBatch ?? it.requiresBatch,
                                requiresExpiry: p?.requiresExpiry ?? it.requiresExpiry,
                              });
                            }}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                          >
                            <option value="">Selecione o produto...</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                [{p.sku}] {p.name} ({p.mainUnit})
                              </option>
                            ))}
                          </select>
                        )}

                        {it.action === "CREATE_NEW" && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              value={it.sku}
                              onChange={(e) => updateItem(idx, { sku: e.target.value })}
                              placeholder="SKU"
                              className="rounded border border-slate-300 px-2 py-1 font-mono"
                            />
                            <input
                              value={it.mainUnit}
                              onChange={(e) => updateItem(idx, { mainUnit: e.target.value.toUpperCase() })}
                              placeholder="Unid. Princ."
                              className="rounded border border-slate-300 px-2 py-1"
                            />
                            <input
                              value={it.newName}
                              onChange={(e) => updateItem(idx, { newName: e.target.value })}
                              placeholder="Nome do produto"
                              className="col-span-2 rounded border border-slate-300 px-2 py-1"
                            />
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-500">1 {it.xmlUnit} =</span>
                          <input
                            type="number"
                            step="0.0001"
                            min="0.0001"
                            value={it.conversionFactor}
                            onChange={(e) =>
                              updateItem(idx, { conversionFactor: Number(e.target.value) || 1 })
                            }
                            className="w-16 rounded border border-slate-300 px-2 py-1 tabular-nums"
                          />
                          <span className="font-semibold text-slate-700">{it.mainUnit}</span>
                        </div>
                        <div className="font-semibold text-emerald-700 tabular-nums">
                          Entra: {(it.quantity * (it.conversionFactor || 1)).toLocaleString("pt-BR")}{" "}
                          {it.mainUnit}
                        </div>
                      </td>

                      <td className="px-4 py-3 space-y-1.5">
                        {it.batches.length > 1 ? (
                          <div className="space-y-1">
                            {it.batches.map((b, bIdx) => (
                              <div key={bIdx} className="rounded bg-slate-50 px-2 py-1 font-mono">
                                {b.batchNumber} • {b.quantity} • Val: {b.expiryDate ?? "—"}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <>
                            <input
                              value={it.batchNumber}
                              onChange={(e) => updateItem(idx, { batchNumber: e.target.value })}
                              placeholder={it.requiresBatch ? "Lote obrigatório *" : "Lote (opcional)"}
                              className="w-full rounded border border-slate-300 px-2 py-1 font-mono"
                            />
                            <input
                              type="date"
                              value={it.expiryDate}
                              onChange={(e) => updateItem(idx, { expiryDate: e.target.value })}
                              className="w-full rounded border border-slate-300 px-2 py-1"
                            />
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
