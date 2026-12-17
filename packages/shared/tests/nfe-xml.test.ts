import { describe, it, expect } from "vitest";
import { parseNfeXml } from "../src";

const SAMPLE_NFE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe>
    <infNFe Id="NFe35261244555666000122550010000123451000123456" versao="4.00">
      <ide>
        <nNF>12345</nNF>
        <serie>1</serie>
        <dhEmi>2026-12-15T10:30:00-03:00</dhEmi>
      </ide>
      <emit>
        <CNPJ>44555666000122</CNPJ>
        <xNome>Distribuidora MedSul Ltda</xNome>
        <enderEmit>
          <xLgr>Av. Brasil</xLgr>
          <nro>1500</nro>
          <xBairro>Centro</xBairro>
          <xMun>São Paulo</xMun>
          <UF>SP</UF>
          <fone>1140028922</fone>
        </enderEmit>
      </emit>
      <det nItem="1">
        <prod>
          <cProd>789001</cProd>
          <cEAN>7891234567890</cEAN>
          <xProd>Dipirona Sódica 500mg</xProd>
          <NCM>30049099</NCM>
          <uCom>CX</uCom>
          <qCom>5.0000</qCom>
          <vUnCom>4.5000</vUnCom>
          <vProd>22.50</vProd>
          <rastro>
            <nLote>LOTE-NF-01</nLote>
            <qLote>5.000</qLote>
            <dFab>2026-01-10</dFab>
            <dVal>2028-01-10</dVal>
          </rastro>
        </prod>
      </det>
      <det nItem="2">
        <prod>
          <cProd>AMBEV-09</cProd>
          <cEAN>SEM GTIN</cEAN>
          <cEANTrib>7891149010509</cEANTrib>
          <xProd>Brahma Chopp 350ml Fardo c/12</xProd>
          <uCom>FD</uCom>
          <qCom>10</qCom>
          <vUnCom>36.00</vUnCom>
          <vProd>360.00</vProd>
        </prod>
      </det>
    </infNFe>
  </NFe>
</nfeProc>`;

describe("Parser de XML NF-e 4.00", () => {
  it("extrai chave de acesso, emitente formatado, EAN/cEANTrib e rastreabilidade de lote/validade", () => {
    const doc = parseNfeXml(SAMPLE_NFE_XML);

    expect(doc.invoice).toEqual({
      accessKey: "35261244555666000122550010000123451000123456",
      number: "12345",
      series: "1",
      issuedAt: "2026-12-15T10:30:00-03:00",
    });

    expect(doc.supplier.document).toBe("44.555.666/0001-22");
    expect(doc.supplier.name).toBe("Distribuidora MedSul Ltda");

    expect(doc.items).toHaveLength(2);
    expect(doc.items[0]).toMatchObject({
      itemNumber: 1,
      supplierCode: "789001",
      ean: "7891234567890",
      unit: "CX",
      quantity: 5,
      unitCost: 4.5,
      batches: [
        {
          batchNumber: "LOTE-NF-01",
          quantity: 5,
          manufacturedAt: "2026-01-10",
          expiryDate: "2028-01-10",
        },
      ],
    });
    expect(doc.items[1]).toMatchObject({
      itemNumber: 2,
      ean: "7891149010509",
      unit: "FD",
      quantity: 10,
      batches: [],
    });
  });
});
