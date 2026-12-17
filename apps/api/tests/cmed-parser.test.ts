import { describe, it, expect } from "vitest";
import { parseCmedCsvText } from "../src/services/anvisa-cmed.service";

describe("Parser oficial CMED / ANVISA", () => {
  it("interpreta linhas reais da tabela TA_PRECO_MEDICAMENTO com substâncias compostas, EANs vazios e decimais BR", () => {
    const sample = `SUBSTÂNCIA;CNPJ;LABORATÓRIO;CÓDIGO GGREM;REGISTRO;EAN 1;EAN 2;EAN 3;PRODUTO;APRESENTAÇÃO;CLASSE TERAPÊUTICA;TIPO DE PRODUTO (STATUS DO PRODUTO);REGIME DE PREÇO;PF 18 %;PMC 18 %;RESTRIÇÃO HOSPITALAR;TARJA
"21-ACETATO DE DEXAMETASONA;CLOTRIMAZOL";18.459.628/0001-15;BAYER S.A.;538912020009303;1705600230032;7891106000956;    -     ;    -     ;BAYCUTEN N;10 MG/G CREM DERM 40 G;D7B2 - CORTICOESTERÓIDES;Novo;Regulado;33,46;46,26;Não;Tarja Vermelha
ABATACEPTE;56.998.982/0001-07;BRISTOL;505107701157215;1018003900019;7896016806469;    -     ;    -     ;ORENCIA;250 MG PO LIOF;M1C - ANTI-REUMÁTICOS;Biológico;Regulado;2589,85;;Sim;Tarja Vermelha`;

    const rows = parseCmedCsvText(sample);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      ggremCode: "538912020009303",
      registroAnvisa: "1705600230032",
      ean1: "7891106000956",
      ean2: null,
      ean3: null,
      substance: "21-ACETATO DE DEXAMETASONA;CLOTRIMAZOL",
      productName: "BAYCUTEN N",
      pf18: 33.46,
      pmc18: 46.26,
      hospitalRestriction: false,
      tarja: "Tarja Vermelha",
    });
    expect(rows[1]).toMatchObject({
      ggremCode: "505107701157215",
      pf18: 2589.85,
      pmc18: null,
      hospitalRestriction: true,
    });
  });
});
