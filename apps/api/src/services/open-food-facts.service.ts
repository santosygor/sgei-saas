import { prisma } from "../config/prisma";

export interface BeverageCandidate {
  barcode: string;
  productName: string;
  brand: string | null;
  quantityText: string | null;
  category: string | null;
  imageUrl: string | null;
}

const DEFAULT_AMBEV_QUERIES = [
  "Brahma",
  "Skol",
  "Antarctica",
  "Guarana Antarctica",
  "Corona",
  "Budweiser",
  "Spaten",
  "Stella Artois",
  "Becks",
  "Original Cerveja",
];

function normalizeCategory(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/^[a-z]{2}:/, "").replace(/-/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 80);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 12_000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "SGEI-SaaS/1.0 (Estoque Multiempresa)" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupBeverageByEan(ean: string) {
  const digits = ean.replace(/\D/g, "");
  if (digits.length < 8) return null;

  const cached = await prisma.beverageCatalog.findUnique({ where: { barcode: digits } });
  if (cached) return cached;

  const data = await fetchJsonWithTimeout<{
    status?: number;
    product?: {
      code?: string;
      product_name?: string;
      brands?: string;
      quantity?: string;
      categories_tags?: string[];
      image_front_small_url?: string;
    };
  }>(`https://world.openfoodfacts.org/api/v2/product/${digits}.json`);

  if (!data || data.status !== 1 || !data.product?.product_name) {
    return null;
  }

  const p = data.product;
  return prisma.beverageCatalog.upsert({
    where: { barcode: digits },
    update: {
      productName: p.product_name!.trim().slice(0, 160),
      brand: p.brands?.trim().slice(0, 80) || null,
      quantityText: p.quantity?.trim().slice(0, 40) || null,
      category: normalizeCategory(p.categories_tags?.[0]),
      imageUrl: p.image_front_small_url ?? null,
    },
    create: {
      barcode: digits,
      productName: p.product_name!.trim().slice(0, 160),
      brand: p.brands?.trim().slice(0, 80) || null,
      quantityText: p.quantity?.trim().slice(0, 40) || null,
      category: normalizeCategory(p.categories_tags?.[0]),
      imageUrl: p.image_front_small_url ?? null,
      source: "OPEN_FOOD_FACTS",
    },
  });
}

export async function searchAndCacheOpenFoodFacts(query: string, pageSize = 15): Promise<number> {
  const q = query.trim();
  if (!q) return 0;

  const url = `https://br.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
    q
  )}&search_simple=1&action=process&json=1&page_size=${pageSize}`;

  const data = await fetchJsonWithTimeout<{
    products?: Array<{
      code?: string;
      product_name?: string;
      brands?: string;
      quantity?: string;
      categories_tags?: string[];
      image_front_small_url?: string;
    }>;
  }>(url, 15_000);

  if (!data?.products || data.products.length === 0) return 0;

  let saved = 0;
  for (const p of data.products) {
    const code = p.code?.replace(/\D/g, "") ?? "";
    const name = p.product_name?.trim() ?? "";
    if (code.length < 8 || name.length < 2) continue;

    await prisma.beverageCatalog.upsert({
      where: { barcode: code },
      update: {
        productName: name.slice(0, 160),
        brand: p.brands?.trim().slice(0, 80) || null,
        quantityText: p.quantity?.trim().slice(0, 40) || null,
        category: normalizeCategory(p.categories_tags?.[0]),
        imageUrl: p.image_front_small_url ?? null,
      },
      create: {
        barcode: code,
        productName: name.slice(0, 160),
        brand: p.brands?.trim().slice(0, 80) || null,
        quantityText: p.quantity?.trim().slice(0, 40) || null,
        category: normalizeCategory(p.categories_tags?.[0]),
        imageUrl: p.image_front_small_url ?? null,
        source: "OPEN_FOOD_FACTS",
      },
    });
    saved += 1;
  }

  return saved;
}

export async function syncAmbevStarterPortfolio(): Promise<{ totalSaved: number; totalInCatalog: number }> {
  let totalSaved = 0;
  for (const term of DEFAULT_AMBEV_QUERIES) {
    totalSaved += await searchAndCacheOpenFoodFacts(term, 10);
  }
  const totalInCatalog = await prisma.beverageCatalog.count();
  return { totalSaved, totalInCatalog };
}
