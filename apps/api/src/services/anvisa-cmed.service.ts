import { prisma } from "../config/prisma";

export const ANVISA_CMED_URL =
  "https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv";

export interface ParsedMedicationRow {
  ggremCode: string;
  registroAnvisa: string;
  ean1: string | null;
  ean2: string | null;
  ean3: string | null;
  substance: string;
  laboratory: string;
  productName: string;
  presentation: string;
  therapeuticClass: string | null;
  productType: string | null;
  pf18: number | null;
  pmc18: number | null;
  tarja: string | null;
  hospitalRestriction: boolean;
}

function splitSemicolonCsvLine(line: string): string[] {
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
    } else if (ch === ";" && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeColName(col: string): string {
  return col
    .replace(/^\uFEFF/, "")
    .replace(/\u00A0/g, " ")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function cleanEan(raw: string | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

function parseBrDecimal(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return null;
  const num = Number(trimmed.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(num) ? num : null;
}

export function parseCmedCsvText(csvText: string): ParsedMedicationRow[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  // Localiza linha de cabeçalho (alguns CSVs da CMED possuem linhas informativas antes do cabeçalho)
  let headerIdx = -1;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 60); i += 1) {
    const cols = splitSemicolonCsvLine(lines[i]).map(normalizeColName);
    if (cols.includes("SUBSTANCIA") && cols.includes("PRODUTO")) {
      headerIdx = i;
      headers = cols;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error("Cabeçalho oficial da tabela CMED/ANVISA não identificado no arquivo.");
  }

  const colIndex = (name: string) => headers.indexOf(name);
  const idxSubstance = colIndex("SUBSTANCIA");
  const idxLab = colIndex("LABORATORIO");
  const idxGgrem = colIndex("CODIGO GGREM");
  const idxRegistro = colIndex("REGISTRO");
  const idxEan1 = colIndex("EAN 1");
  const idxEan2 = colIndex("EAN 2");
  const idxEan3 = colIndex("EAN 3");
  const idxProduct = colIndex("PRODUTO");
  const idxPresentation = colIndex("APRESENTACAO");
  const idxClass = colIndex("CLASSE TERAPEUTICA");
  const idxType = colIndex("TIPO DE PRODUTO (STATUS DO PRODUTO)");
  const idxPf18 = colIndex("PF 18 %") !== -1 ? colIndex("PF 18 %") : colIndex("PF 18%");
  const idxPmc18 = colIndex("PMC 18 %") !== -1 ? colIndex("PMC 18 %") : colIndex("PMC 18%");
  const idxTarja = colIndex("TARJA");
  const idxHospital = colIndex("RESTRICAO HOSPITALAR");

  const mapByGgrem = new Map<string, ParsedMedicationRow>();

  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const cells = splitSemicolonCsvLine(lines[i]);
    const ggremCode = (cells[idxGgrem] ?? "").trim();
    const productName = (cells[idxProduct] ?? "").trim();
    if (!ggremCode || !productName) continue;

    const substance = (cells[idxSubstance] ?? "").trim() || "Não informada";
    const laboratory = (cells[idxLab] ?? "").trim() || "Não informado";
    const presentation = (cells[idxPresentation] ?? "").trim();
    const registroAnvisa = (cells[idxRegistro] ?? "").trim();

    const row: ParsedMedicationRow = {
      ggremCode,
      registroAnvisa,
      ean1: cleanEan(cells[idxEan1]),
      ean2: cleanEan(cells[idxEan2]),
      ean3: cleanEan(cells[idxEan3]),
      substance,
      laboratory,
      productName,
      presentation,
      therapeuticClass: (cells[idxClass] ?? "").trim() || null,
      productType: (cells[idxType] ?? "").trim() || null,
      pf18: idxPf18 >= 0 ? parseBrDecimal(cells[idxPf18]) : null,
      pmc18: idxPmc18 >= 0 ? parseBrDecimal(cells[idxPmc18]) : null,
      tarja: (cells[idxTarja] ?? "").trim() || null,
      hospitalRestriction:
        (cells[idxHospital] ?? "")
          .trim()
          .toUpperCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "") === "SIM",
    };

    mapByGgrem.set(ggremCode, row);
  }

  return Array.from(mapByGgrem.values());
}

export async function syncAnvisaCmedFromUrl(
  syncedById?: string,
  sourceUrl = ANVISA_CMED_URL
): Promise<{ totalRows: number; syncedAt: Date }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  let csvText = "";
  try {
    const res = await fetch(sourceUrl, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Falha ao baixar tabela CMED da ANVISA (HTTP ${res.status})`);
    }
    const buf = await res.arrayBuffer();
    try {
      csvText = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch {
      csvText = new TextDecoder("latin1").decode(buf);
    }
  } finally {
    clearTimeout(timeout);
  }

  const rows = parseCmedCsvText(csvText);
  if (rows.length === 0) {
    throw new Error("Nenhum medicamento válido encontrado na planilha baixada.");
  }

  const syncedAt = new Date();

  await prisma.$transaction(
    async (tx) => {
      await tx.medicationCatalog.deleteMany({});

      const chunkSize = 1000;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        await tx.medicationCatalog.createMany({
          data: chunk,
          skipDuplicates: true,
        });
      }

      await tx.medicationSyncLog.create({
        data: {
          sourceUrl,
          totalRows: rows.length,
          syncedById: syncedById ?? null,
          syncedAt,
        },
      });
    },
    { timeout: 60_000 }
  );

  return { totalRows: rows.length, syncedAt };
}
