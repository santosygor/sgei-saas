import { XMLParser } from "fast-xml-parser";
import { roundQty } from "./stock-math";

export interface NfeBatchInfo {
  batchNumber: string;
  quantity: number;
  manufacturedAt: string | null;
  expiryDate: string | null;
}

export interface NfeParsedItem {
  itemNumber: number;
  supplierCode: string;
  ean: string | null;
  name: string;
  ncm: string | null;
  unit: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  batches: NfeBatchInfo[];
}

export interface NfeParsedDocument {
  invoice: {
    accessKey: string | null;
    number: string;
    series: string | null;
    issuedAt: string | null;
  };
  supplier: {
    document: string | null;
    name: string;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
  items: NfeParsedItem[];
}

function cleanEan(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed === "SEM GTIN") return null;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

function toNum(raw: unknown, fallback = 0): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw !== "string") return fallback;
  const n = Number(raw.trim().replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

function formatCnpjCpf(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const d = raw.replace(/\D/g, "");
  if (d.length === 14) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  if (d.length === 11) {
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  return d || null;
}

/**
 * Faz o parse estruturado de arquivos XML de NF-e 4.00 (SEFAZ Brasil),
 * preservando zeros à esquerda de EAN/CNPJ e extraindo lotes/validades (<rastro>).
 */
export function parseNfeXml(xmlContent: string): NfeParsedDocument {
  if (!xmlContent || !xmlContent.trim()) {
    throw new Error("Conteúdo XML vazio.");
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: false,
    trimValues: true,
    isArray: (tagName) => tagName === "det" || tagName === "rastro",
  });

  const parsed = parser.parse(xmlContent);
  const infNFe =
    parsed?.nfeProc?.NFe?.infNFe ??
    parsed?.NFe?.infNFe ??
    parsed?.infNFe;

  if (!infNFe || !infNFe.ide || !infNFe.emit) {
    throw new Error("XML não possui estrutura válida de NF-e (<infNFe> / <ide> / <emit>).");
  }

  const rawId = typeof infNFe["@_Id"] === "string" ? infNFe["@_Id"] : "";
  const accessKey = rawId.replace(/^NFe/i, "").replace(/\D/g, "") || null;

  const ide = infNFe.ide;
  const emit = infNFe.emit;
  const ender = emit.enderEmit ?? {};
  const addressParts = [
    ender.xLgr && ender.nro ? `${ender.xLgr}, ${ender.nro}` : ender.xLgr,
    ender.xBairro,
    ender.xMun && ender.UF ? `${ender.xMun}/${ender.UF}` : ender.xMun,
  ].filter(Boolean);

  const detList = Array.isArray(infNFe.det) ? infNFe.det : infNFe.det ? [infNFe.det] : [];
  if (detList.length === 0) {
    throw new Error("A NF-e não contém itens (<det>).");
  }

  const items: NfeParsedItem[] = detList.map((det: any, idx: number) => {
    const prod = det.prod ?? {};
    const quantity = roundQty(toNum(prod.qCom, 0), 4);
    const totalCost = roundQty(toNum(prod.vProd, 0), 2);
    const unitCost =
      prod.vUnCom !== undefined
        ? roundQty(toNum(prod.vUnCom, 0), 4)
        : quantity > 0
          ? roundQty(totalCost / quantity, 4)
          : 0;

    const rastroList = Array.isArray(prod.rastro)
      ? prod.rastro
      : prod.rastro
        ? [prod.rastro]
        : [];

    const batches: NfeBatchInfo[] = rastroList
      .filter((r: any) => r?.nLote)
      .map((r: any) => ({
        batchNumber: String(r.nLote).trim(),
        quantity: roundQty(toNum(r.qLote, quantity), 4),
        manufacturedAt: typeof r.dFab === "string" ? r.dFab.slice(0, 10) : null,
        expiryDate: typeof r.dVal === "string" ? r.dVal.slice(0, 10) : null,
      }));

    return {
      itemNumber: Number(det["@_nItem"] ?? idx + 1) || idx + 1,
      supplierCode: String(prod.cProd ?? `ITEM-${idx + 1}`).trim(),
      ean: cleanEan(prod.cEAN) ?? cleanEan(prod.cEANTrib),
      name: String(prod.xProd ?? "Item sem descrição").trim(),
      ncm: prod.NCM ? String(prod.NCM).trim() : null,
      unit: String(prod.uCom ?? prod.uTrib ?? "UN").trim().toUpperCase(),
      quantity,
      unitCost,
      totalCost,
      batches,
    };
  });

  return {
    invoice: {
      accessKey,
      number: String(ide.nNF ?? "").trim() || "S/N",
      series: ide.serie !== undefined ? String(ide.serie).trim() : null,
      issuedAt: typeof ide.dhEmi === "string" ? ide.dhEmi : typeof ide.dEmi === "string" ? ide.dEmi : null,
    },
    supplier: {
      document: formatCnpjCpf(emit.CNPJ ?? emit.CPF),
      name: String(emit.xNome ?? emit.xFant ?? "Fornecedor NF-e").trim(),
      email: typeof emit.email === "string" ? emit.email.trim() : null,
      phone: ender.fone ? String(ender.fone).trim() : null,
      address: addressParts.length > 0 ? addressParts.join(" - ").slice(0, 255) : null,
    },
    items,
  };
}
