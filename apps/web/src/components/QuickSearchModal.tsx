"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowDownCircle, ArrowUpCircle, Barcode, X, Pill, Beer } from "lucide-react";
import { PERMISSIONS } from "@sgei/shared";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export function QuickSearchModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { hasPermission } = useAuth();
  const canManageProducts = hasPermission(PERMISSIONS.PRODUCTS_MANAGE);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [anvisaMatches, setAnvisaMatches] = useState<any[]>([]);
  const [beverageMatches, setBeverageMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (open) {
      setQuery("");
      setResults([]);
      setAnvisaMatches([]);
      setBeverageMatches([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !query.trim()) {
      setResults([]);
      setAnvisaMatches([]);
      setBeverageMatches([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiFetch<{
          products: any[];
          anvisaMatches?: any[];
          beverageMatches?: any[];
        }>(`/products/lookup?includeCatalog=true&q=${encodeURIComponent(query.trim())}`);
        setResults(res.products);
        setAnvisaMatches(res.anvisaMatches ?? []);
        setBeverageMatches(res.beverageMatches ?? []);
      } catch {
        setResults([]);
        setAnvisaMatches([]);
        setBeverageMatches([]);
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  function go(path: string) {
    onClose();
    router.push(path);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <Search className="h-5 w-5 text-emerald-600 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && results.length === 1) {
                go(`/movements?productId=${results[0].id}&type=OUTBOUND`);
              }
            }}
            placeholder="Bipar código de barras (EAN), digitar SKU ou nome do produto..."
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
          {loading && (
            <div className="p-4 text-center text-xs text-slate-500">Buscando produtos...</div>
          )}

          {!loading && query.trim() && results.length === 0 && anvisaMatches.length === 0 && beverageMatches.length === 0 && (
            <div className="p-6 text-center text-sm text-slate-500">
              Nenhum produto encontrado para &ldquo;{query}&rdquo;.
            </div>
          )}

          {!query.trim() && (
            <div className="p-6 text-center text-xs text-slate-500">
              Dica: use o leitor de código de barras ou digite parte do nome/SKU. Pressione{" "}
              <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">Enter</kbd> quando houver 1 item para abrir saída rápida.
            </div>
          )}

          {results.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50"
            >
              <div>
                <div className="font-semibold text-sm text-slate-900">{p.name}</div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono">SKU: {p.sku}</span>
                  {p.barcode && (
                    <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                      <Barcode className="h-3 w-3" /> {p.barcode}
                    </span>
                  )}
                  <span>
                    Saldo:{" "}
                    <strong className={p.currentStock <= p.minStock ? "text-rose-600" : "text-emerald-700"}>
                      {p.currentStock} {p.mainUnit}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => go(`/movements?productId=${p.id}&type=INBOUND`)}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <ArrowDownCircle className="h-3.5 w-3.5" /> Entrada
                </button>
                <button
                  onClick={() => go(`/movements?productId=${p.id}&type=OUTBOUND`)}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" /> Saída
                </button>
                <button
                  onClick={() => go(`/products?search=${encodeURIComponent(p.sku)}`)}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Cadastro
                </button>
              </div>
            </div>
          ))}

          {anvisaMatches.length > 0 && (
            <div className="bg-emerald-50/40 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Encontrados na Base Oficial ANVISA / CMED
            </div>
          )}

          {anvisaMatches.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-emerald-50/30"
            >
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900">
                  <Pill className="h-3.5 w-3.5 text-emerald-600" />
                  {m.productName} — {m.presentation}
                </div>
                <div className="text-xs text-slate-500">
                  {m.substance} • {m.laboratory} {m.ean1 ? `• EAN ${m.ean1}` : ""}
                </div>
              </div>
              {canManageProducts && (
                <button
                  onClick={async () => {
                    await apiFetch("/medications/import-to-stock", {
                      method: "POST",
                      body: JSON.stringify({ medicationIds: [m.id], mainUnit: "CX", minStock: 5 }),
                    });
                    go(`/products?search=${encodeURIComponent(m.productName)}`);
                  }}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  + Importar p/ Estoque
                </button>
              )}
            </div>
          ))}

          {beverageMatches.length > 0 && (
            <div className="bg-amber-50/50 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-amber-800">
              Encontrados no Catálogo de Bebidas / GTIN
            </div>
          )}

          {beverageMatches.map((b) => (
            <div
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-amber-50/30"
            >
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900">
                  <Beer className="h-3.5 w-3.5 text-amber-600" />
                  {b.productName} {b.quantityText ? `(${b.quantityText})` : ""}
                </div>
                <div className="text-xs text-slate-500">
                  {b.brand || "Bebida"} • EAN {b.barcode}
                </div>
              </div>
              {canManageProducts && (
                <button
                  onClick={async () => {
                    await apiFetch("/beverages/import-to-stock", {
                      method: "POST",
                      body: JSON.stringify({ beverageIds: [b.id], mainUnit: "UN", minStock: 12 }),
                    });
                    go(`/products?search=${encodeURIComponent(b.productName)}`);
                  }}
                  className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  + Importar p/ Estoque
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
