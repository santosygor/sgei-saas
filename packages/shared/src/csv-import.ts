export interface ParsedCsvProductRow {
  lineNumber: number;
  sku: string;
  barcode: string | null;
  name: string;
  category: string | null;
  mainUnit: string;
  minStock: number;
  costPrice: number;
  requiresBatch: boolean;
  requiresExpiry: boolean;
  initialStock: number;
  batchNumber: string | null;
  expiryDate: string | null;
}

export interface CsvParseIssue {
  lineNumber: number;
  message: string;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeader(h: string): string {
  return h
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseLocaleNumber(raw: string | undefined, fallback = 0): number | null {
  if (raw === undefined || raw.trim() === "") return fallback;
  const cleaned = raw.trim().replace(/\s+/g, "");
  // Suporta "1.234,56" ou "12,50" ou "12.50"
  const normalized =
    cleaned.includes(",") && cleaned.includes(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(",", ".");
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function parseBooleanFlag(raw: string | undefined, fallback = false): boolean {
  if (!raw || !raw.trim()) return fallback;
  const v = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (["sim", "s", "true", "1", "yes", "y"].includes(v)) return true;
  if (["nao", "n", "false", "0", "no"].includes(v)) return false;
  return fallback;
}

function normalizeDateInput(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const s = raw.trim();
  // Aceita DD/MM/YYYY ou YYYY-MM-DD
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s;
  }
  return null;
}

const HEADER_ALIAS: Record<string, keyof ParsedCsvProductRow> = {
  sku: "sku",
  codigo: "sku",
  cod: "sku",
  ean: "barcode",
  barcode: "barcode",
  codigo_barras: "barcode",
  codigo_de_barras: "barcode",
  gtin: "barcode",
  nome: "name",
  name: "name",
  produto: "name",
  descricao: "name",
  categoria: "category",
  category: "category",
  departamento: "category",
  unidade: "mainUnit",
  unidade_principal: "mainUnit",
  main_unit: "mainUnit",
  un: "mainUnit",
  estoque_minimo: "minStock",
  min_stock: "minStock",
  minimo: "minStock",
  custo: "costPrice",
  preco_custo: "costPrice",
  cost_price: "costPrice",
  controla_lote: "requiresBatch",
  exige_lote: "requiresBatch",
  lote_obrigatorio: "requiresBatch",
  requires_batch: "requiresBatch",
  controla_validade: "requiresExpiry",
  exige_validade: "requiresExpiry",
  validade_obrigatoria: "requiresExpiry",
  requires_expiry: "requiresExpiry",
  saldo_inicial: "initialStock",
  estoque_inicial: "initialStock",
  initial_stock: "initialStock",
  quantidade: "initialStock",
  lote: "batchNumber",
  numero_lote: "batchNumber",
  batch_number: "batchNumber",
  validade: "expiryDate",
  data_validade: "expiryDate",
  expiry_date: "expiryDate",
};

/**
 * Faz o parse tolerante de planilhas CSV (vírgula ou ponto-e-vírgula) para importação de catálogo e saldo inicial.
 */
export function parseProductsCsv(csvText: string): {
  rows: ParsedCsvProductRow[];
  issues: CsvParseIssue[];
} {
  const cleanText = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleanText) {
    return { rows: [], issues: [{ lineNumber: 1, message: "Arquivo CSV vazio." }] };
  }

  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      rows: [],
      issues: [{ lineNumber: 1, message: "A planilha precisa conter cabeçalho e ao menos 1 linha de produto." }],
    };
  }

  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const delimiter = semicolonCount >= commaCount ? ";" : ",";

  const rawHeaders = splitCsvLine(headerLine, delimiter);
  const mappedFields = rawHeaders.map((h) => HEADER_ALIAS[normalizeHeader(h)] ?? null);

  if (!mappedFields.includes("sku") || !mappedFields.includes("name")) {
    return {
      rows: [],
      issues: [
        {
          lineNumber: 1,
          message: "Cabeçalho inválido: colunas obrigatórias 'SKU' e 'Nome' não foram encontradas.",
        },
      ],
    };
  }

  const rows: ParsedCsvProductRow[] = [];
  const issues: CsvParseIssue[] = [];

  for (let idx = 1; idx < lines.length; idx += 1) {
    const lineNumber = idx + 1;
    const cells = splitCsvLine(lines[idx], delimiter);
    const record: Record<string, string> = {};

    mappedFields.forEach((field, colIdx) => {
      if (field && cells[colIdx] !== undefined) {
        record[field] = cells[colIdx];
      }
    });

    const sku = (record.sku ?? "").trim();
    const name = (record.name ?? "").trim();
    const mainUnit = ((record.mainUnit ?? "UN").trim() || "UN").toUpperCase();

    if (!sku) {
      issues.push({ lineNumber, message: "SKU obrigatório." });
      continue;
    }
    if (name.length < 2) {
      issues.push({ lineNumber, message: `SKU ${sku}: nome deve ter ao menos 2 caracteres.` });
      continue;
    }

    const minStock = parseLocaleNumber(record.minStock, 0);
    const costPrice = parseLocaleNumber(record.costPrice, 0);
    const initialStock = parseLocaleNumber(record.initialStock, 0);

    if (minStock === null || minStock < 0) {
      issues.push({ lineNumber, message: `SKU ${sku}: estoque mínimo inválido.` });
      continue;
    }
    if (costPrice === null || costPrice < 0) {
      issues.push({ lineNumber, message: `SKU ${sku}: custo unitário inválido.` });
      continue;
    }
    if (initialStock === null || initialStock < 0) {
      issues.push({ lineNumber, message: `SKU ${sku}: saldo inicial inválido.` });
      continue;
    }

    const requiresExpiry = parseBooleanFlag(record.requiresExpiry, false);
    const requiresBatch = requiresExpiry ? true : parseBooleanFlag(record.requiresBatch, false);
    const batchNumber = record.batchNumber?.trim() || null;

    let expiryDate: string | null = null;
    if (record.expiryDate?.trim()) {
      expiryDate = normalizeDateInput(record.expiryDate);
      if (!expiryDate) {
        issues.push({
          lineNumber,
          message: `SKU ${sku}: data de validade inválida (use YYYY-MM-DD ou DD/MM/AAAA).`,
        });
        continue;
      }
    }

    if (initialStock > 0 && requiresBatch && !batchNumber) {
      issues.push({
        lineNumber,
        message: `SKU ${sku}: produto exige lote e possui saldo inicial > 0; informe a coluna 'numero_lote'.`,
      });
      continue;
    }
    if (initialStock > 0 && requiresExpiry && !expiryDate) {
      issues.push({
        lineNumber,
        message: `SKU ${sku}: produto exige validade e possui saldo inicial > 0; informe a coluna 'data_validade'.`,
      });
      continue;
    }

    rows.push({
      lineNumber,
      sku,
      barcode: record.barcode?.trim() || null,
      name,
      category: record.category?.trim() || null,
      mainUnit,
      minStock,
      costPrice,
      requiresBatch,
      requiresExpiry,
      initialStock,
      batchNumber,
      expiryDate,
    });
  }

  return { rows, issues };
}
