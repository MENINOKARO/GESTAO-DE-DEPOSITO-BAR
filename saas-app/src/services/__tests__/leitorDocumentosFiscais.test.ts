import { describe, expect, it } from 'vitest';
import {
  calcularVencimentoFatorFebraban,
  interpretarCodigoDocumento,
  parseBoletoBancario,
  parseBoletoConcessionaria,
  parseChaveNfe,
  parsePixEmv,
  parseXmlNfe
} from '../../utils/leitorDocumentosFiscais';

describe('leitorDocumentosFiscais - Boleto, PIX, Chave NF-e e XML', () => {
  it('calcula vencimento FEBRABAN pré-22/02/2025 e pós-22/02/2025 (fator reiniciado em 1000)', () => {
    // Ciclo antigo: 1997-10-07 + 9999 dias = 2025-02-21
    expect(calcularVencimentoFatorFebraban(9999, new Date(2025, 1, 20))).toBe('2025-02-21');
    // Ciclo novo (pós-22/02/2025): fator 1000 = 2025-02-22
    expect(calcularVencimentoFatorFebraban(1000, new Date(2026, 11, 8))).toBe('2025-02-22');
    // Ciclo novo: fator 1500 = 2025-02-22 + 500 dias = 2026-07-07
    expect(calcularVencimentoFatorFebraban(1500, new Date(2026, 11, 8))).toBe('2026-07-07');
  });

  it('decodifica boleto bancário 47 dígitos (linha digitável) com banco, valor e vencimento', () => {
    // Banco 341 (Itaú), fator 1500 (2026-07-07), valor R$ 245,90 (0000024590)
    const linha47 = '341910900800000000000000000000001' + '1500' + '0000024590';
    const doc = parseBoletoBancario(linha47, new Date(2026, 11, 8));
    expect(doc).not.toBeNull();
    expect(doc?.tipo).toBe('BOLETO_BANCARIO');
    expect(doc?.fornecedor).toBe('Boleto Itaú');
    expect(doc?.valor).toBe(245.9);
    expect(doc?.vencimento).toBe('2026-07-07');
    expect(doc?.formaPagamento).toBe('Boleto');
  });

  it('decodifica boleto de concessionária 48 dígitos (Energia = segmento 3)', () => {
    // 4 blocos de 11+1 DV -> código 44d: 836000000018950... (valor R$ 189,50)
    const b1 = '83600000001' + '0';
    const b2 = '89500000000' + '0';
    const b3 = '00000000000' + '0';
    const b4 = '00000000000' + '0';
    const doc = parseBoletoConcessionaria(b1 + b2 + b3 + b4);
    expect(doc).not.toBeNull();
    expect(doc?.tipo).toBe('BOLETO_CONCESSIONARIA');
    expect(doc?.categoriaSugerida).toBe('Energia / Água');
    expect(doc?.valor).toBe(189.5);
    expect(doc?.formaPagamento).toBe('Boleto');
  });

  it('decodifica PIX QR Code / Copia e Cola EMV BR Code', () => {
    const pix =
      '00020126360014br.gov.bcb.pix0114123456780001995204000053039865406150.005802BR5918DISTRIBUIDORA KARO6008SALVADOR62120508PED123456304ABCD';
    const doc = parsePixEmv(pix);
    expect(doc).not.toBeNull();
    expect(doc?.tipo).toBe('PIX_EMV');
    expect(doc?.fornecedor).toBe('DISTRIBUIDORA KARO');
    expect(doc?.valor).toBe(150);
    expect(doc?.formaPagamento).toBe('PIX');
    expect(doc?.descricao).toContain('SALVADOR');
    expect(doc?.descricao).toContain('PED12345');
  });

  it('extrai chave 44 dígitos, CNPJ e nº NF de URL QR Code NFC-e da SEFAZ', () => {
    const chave = '29261212345678000199650010000012341000001234';
    const url = `https://nfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx?p=${chave}|2|1|1|HASH`;
    const doc = parseChaveNfe(url, [{ nome: 'Atacadão Karo', obs: 'CNPJ 12.345.678/0001-99' }]);
    expect(doc).not.toBeNull();
    expect(doc?.tipo).toBe('CHAVE_NFE');
    expect(doc?.chaveAcesso).toBe(chave);
    expect(doc?.cnpj).toBe('12.345.678/0001-99');
    expect(doc?.numeroNf).toBe('1234');
    expect(doc?.fornecedor).toBe('Atacadão Karo');
  });

  it('faz parse completo de XML NF-e oficial (emitente, vencimento, forma e itens)', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <nfeProc><NFe><infNFe Id="NFe29261212345678000199550010000043211000004321">
      <ide><nNF>4321</nNF></ide>
      <emit><CNPJ>12345678000199</CNPJ><xNome>AMBEV DISTRIBUIDORA</xNome></emit>
      <det nItem="1"><prod><cEAN>7891149100018</cEAN><xProd>CERVEJA SKOL 350ML</xProd><qCom>24.00</qCom><vUnCom>2.50</vUnCom><vProd>60.00</vProd></prod></det>
      <total><ICMSTot><vNF>60.00</vNF></ICMSTot></total>
      <cobr><dup><dVenc>2026-12-20</dVenc></dup></cobr>
      <pag><detPag><tPag>15</tPag></detPag></pag>
    </infNFe></NFe></nfeProc>`;
    const doc = parseXmlNfe(xml);
    expect(doc).not.toBeNull();
    expect(doc?.tipo).toBe('XML_NFE');
    expect(doc?.fornecedor).toBe('AMBEV DISTRIBUIDORA');
    expect(doc?.numeroNf).toBe('4321');
    expect(doc?.valor).toBe(60);
    expect(doc?.vencimento).toBe('2026-12-20');
    expect(doc?.formaPagamento).toBe('Boleto');
    expect(doc?.itens).toHaveLength(1);
    expect(doc?.itens?.[0]).toMatchObject({
      nome: 'CERVEJA SKOL 350ML',
      quantidade: 24,
      valorUnitario: 2.5,
      ean: '7891149100018'
    });
    expect(interpretarCodigoDocumento(xml).tipo).toBe('XML_NFE');
  });
});
