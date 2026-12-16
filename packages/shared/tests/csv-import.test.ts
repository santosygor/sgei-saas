import { describe, it, expect } from "vitest";
import { parseProductsCsv } from "../src";

describe("Parser de Importação CSV de Produtos", () => {
  it("interpreta CSV padrão Excel brasileiro (;), BOM, vírgula decimal e data DD/MM/AAAA", () => {
    const csv = `\uFEFFSKU;EAN;Nome;Categoria;Unidade;Estoque Minimo;Custo;Controla Lote;Controla Validade;Saldo Inicial;Numero Lote;Data Validade
MED-100;7890001112223;Amoxicilina 500mg;Antibioticos;COMP;30;"1,45";Sim;Sim;120;L-AMX-01;31/12/2027
HIG-200;;Sabonete Neutro;Higiene;UN;10;4,90;Nao;Nao;25;;`;

    const { rows, issues } = parseProductsCsv(csv);

    expect(issues).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      sku: "MED-100",
      barcode: "7890001112223",
      name: "Amoxicilina 500mg",
      category: "Antibioticos",
      mainUnit: "COMP",
      minStock: 30,
      costPrice: 1.45,
      requiresBatch: true,
      requiresExpiry: true,
      initialStock: 120,
      batchNumber: "L-AMX-01",
      expiryDate: "2027-12-31",
    });
    expect(rows[1]).toMatchObject({
      sku: "HIG-200",
      barcode: null,
      costPrice: 4.9,
      requiresBatch: false,
      initialStock: 25,
    });
  });

  it("reporta erro de validação quando produto exige lote/validade com saldo inicial e não informa", () => {
    const csv = `sku,nome,controla_validade,saldo_inicial
MED-999,Ibuprofeno 600mg,sim,50`;

    const { rows, issues } = parseProductsCsv(csv);
    expect(rows).toHaveLength(0);
    expect(issues).toHaveLength(1);
    expect(issues[0].lineNumber).toBe(2);
    expect(issues[0].message).toContain("numero_lote");
  });
});
