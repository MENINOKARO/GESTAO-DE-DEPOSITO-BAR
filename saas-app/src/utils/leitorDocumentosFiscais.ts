export type TipoDocumentoLido =
  | 'BOLETO_BANCARIO'
  | 'BOLETO_CONCESSIONARIA'
  | 'PIX_EMV'
  | 'CHAVE_NFE'
  | 'XML_NFE'
  | 'CODIGO_DESCONHECIDO';

export interface ItemDocumentoFiscal {
  nome: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  ean?: string;
}

export interface DocumentoFiscalLido {
  tipo: TipoDocumentoLido;
  fornecedor?: string;
  descricao?: string;
  cnpj?: string;
  numeroNf?: string;
  chaveAcesso?: string;
  valor?: number;
  vencimento?: string;
  formaPagamento?: string;
  categoriaSugerida?: string;
  codigoOriginal: string;
  resumo: string;
  itens?: ItemDocumentoFiscal[];
}

const BANCOS_BR: Record<string, string> = {
  '001': 'Banco do Brasil',
  '033': 'Santander',
  '077': 'Banco Inter',
  '104': 'Caixa Econômica',
  '208': 'BTG Pactual',
  '237': 'Bradesco',
  '260': 'Nubank',
  '290': 'PagBank',
  '323': 'Mercado Pago',
  '336': 'C6 Bank',
  '341': 'Itaú',
  '422': 'Safra',
  '748': 'Sicredi',
  '756': 'Sicoob'
};

function addDiasUtcYmd(ano: number, mes: number, dia: number, dias: number): string {
  const dt = new Date(Date.UTC(ano, mes - 1, dia + dias));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calcularVencimentoFatorFebraban(fator: number, dataRef: Date = new Date()): string | undefined {
  if (!Number.isInteger(fator) || fator <= 0) return undefined;
  const hojeUtc = Date.UTC(dataRef.getFullYear(), dataRef.getMonth(), dataRef.getDate());
  const cortePos2025 = Date.UTC(2025, 1, 22); // 2025-02-22
  if (hojeUtc >= cortePos2025 && fator >= 1000 && fator < 5000) {
    return addDiasUtcYmd(2025, 2, 22, fator - 1000);
  }
  return addDiasUtcYmd(1997, 10, 7, fator);
}

function formatarCnpj(cnpj14: string): string {
  const d = cnpj14.replace(/\D/g, '');
  if (d.length !== 14) return d;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export function parseBoletoBancario(raw: string, dataRef: Date = new Date()): DocumentoFiscalLido | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 44 && digits.length !== 47) return null;
  if (digits.startsWith('8')) return null;

  let bancoCod = '';
  let fatorStr = '';
  let valorStr = '';
  if (digits.length === 47) {
    bancoCod = digits.slice(0, 3);
    fatorStr = digits.slice(33, 37);
    valorStr = digits.slice(37, 47);
  } else {
    bancoCod = digits.slice(0, 3);
    fatorStr = digits.slice(5, 9);
    valorStr = digits.slice(9, 19);
  }

  const fator = parseInt(fatorStr, 10) || 0;
  const valor = Number((parseInt(valorStr, 10) / 100).toFixed(2));
  const vencimento = calcularVencimentoFatorFebraban(fator, dataRef);
  const nomeBanco = BANCOS_BR[bancoCod] || `Banco ${bancoCod}`;

  return {
    tipo: 'BOLETO_BANCARIO',
    fornecedor: `Boleto ${nomeBanco}`,
    descricao: `Boleto ${nomeBanco} (${digits.slice(0, 10)}...)`,
    valor: valor > 0 ? valor : undefined,
    vencimento,
    formaPagamento: 'Boleto',
    categoriaSugerida: 'Fornecedores',
    codigoOriginal: digits,
    resumo: `Boleto ${nomeBanco}${valor > 0 ? ` • R$ ${valor.toFixed(2)}` : ''}${vencimento ? ` • Venc. ${vencimento.split('-').reverse().join('/')}` : ''}`
  };
}

export function parseBoletoConcessionaria(raw: string): DocumentoFiscalLido | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits.startsWith('8')) return null;
  if (digits.length !== 44 && digits.length !== 48) return null;

  const bar =
    digits.length === 48
      ? digits.slice(0, 11) + digits.slice(12, 23) + digits.slice(24, 35) + digits.slice(36, 47)
      : digits;

  const segmento = bar[1];
  const idValor = bar[2];
  const valor =
    idValor === '6' || idValor === '7'
      ? Number((parseInt(bar.slice(4, 15), 10) / 100).toFixed(2))
      : undefined;

  const mapaSeg: Record<string, { cat: string; nome: string }> = {
    '1': { cat: 'Impostos', nome: 'Tributo / Prefeitura' },
    '2': { cat: 'Energia / Água', nome: 'Conta de Água / Saneamento' },
    '3': { cat: 'Energia / Água', nome: 'Conta de Energia / Gás' },
    '4': { cat: 'Internet / Telefone', nome: 'Conta de Telefone / Internet' },
    '5': { cat: 'Impostos', nome: 'Guia / Órgão Governamental' },
    '6': { cat: 'Outros', nome: 'Carnê / Concessionária' },
    '7': { cat: 'Impostos', nome: 'Multa / Taxa de Trânsito' }
  };
  const info = mapaSeg[segmento] || { cat: 'Outros', nome: 'Conta Concessionária' };

  return {
    tipo: 'BOLETO_CONCESSIONARIA',
    fornecedor: info.nome,
    descricao: `${info.nome} (${digits.slice(0, 12)}...)`,
    valor: valor && valor > 0 ? valor : undefined,
    formaPagamento: 'Boleto',
    categoriaSugerida: info.cat,
    codigoOriginal: digits,
    resumo: `${info.nome}${valor && valor > 0 ? ` • R$ ${valor.toFixed(2)}` : ''}`
  };
}

function parseEmvTlv(payload: string): Map<string, string> {
  const map = new Map<string, string>();
  let idx = 0;
  while (idx + 4 <= payload.length) {
    const tag = payload.slice(idx, idx + 2);
    const len = parseInt(payload.slice(idx + 2, idx + 4), 10);
    if (!Number.isInteger(len) || len < 0 || idx + 4 + len > payload.length) break;
    map.set(tag, payload.slice(idx + 4, idx + 4 + len));
    idx += 4 + len;
  }
  return map;
}

export function parsePixEmv(raw: string): DocumentoFiscalLido | null {
  const txt = raw.trim();
  if (!txt.startsWith('000201')) return null;
  const tags = parseEmvTlv(txt);
  const beneficiario = (tags.get('59') || '').trim();
  const cidade = (tags.get('60') || '').trim();
  const valorRaw = (tags.get('54') || '').trim();
  const valor = valorRaw ? Number(parseFloat(valorRaw).toFixed(2)) : undefined;
  const addData = tags.get('62') ? parseEmvTlv(tags.get('62')!) : null;
  const txid = (addData?.get('05') || '').trim();
  const descParts = [
    beneficiario ? `PIX ${beneficiario}` : 'Pagamento PIX',
    cidade ? `(${cidade})` : '',
    txid && txid !== '***' ? `Ref: ${txid}` : ''
  ].filter(Boolean);

  return {
    tipo: 'PIX_EMV',
    fornecedor: beneficiario || 'Beneficiário PIX',
    descricao: descParts.join(' '),
    valor: valor && !Number.isNaN(valor) && valor > 0 ? valor : undefined,
    formaPagamento: 'PIX',
    categoriaSugerida: 'Fornecedores',
    codigoOriginal: txt,
    resumo: `PIX ${beneficiario || ''}${valor && valor > 0 ? ` • R$ ${valor.toFixed(2)}` : ''}`.trim()
  };
}

export function parseChaveNfe(
  raw: string,
  historicoFornecedores?: Array<{ nome: string; obs?: string }>
): DocumentoFiscalLido | null {
  const match = raw.match(/(?:^|\D)(\d{44})(?:\D|$)/);
  if (!match) return null;
  const chave = match[1];
  const ufCod = parseInt(chave.slice(0, 2), 10);
  const modelo = chave.slice(20, 22);
  if (ufCod < 11 || ufCod > 53 || (modelo !== '55' && modelo !== '65')) {
    return null;
  }
  const cnpj = formatarCnpj(chave.slice(6, 20));
  const numeroNf = String(parseInt(chave.slice(25, 34), 10) || '');
  const tipoNf = modelo === '65' ? 'NFC-e' : 'NF-e';
  const matchHist = (historicoFornecedores || []).find(
    (h) => h.obs && h.obs.replace(/\D/g, '').includes(chave.slice(6, 20))
  );

  return {
    tipo: 'CHAVE_NFE',
    fornecedor: matchHist?.nome,
    cnpj,
    numeroNf,
    chaveAcesso: chave,
    descricao: `${tipoNf} ${numeroNf} • CNPJ ${cnpj}`,
    categoriaSugerida: 'Fornecedores',
    codigoOriginal: chave,
    resumo: `${tipoNf} ${numeroNf} (CNPJ ${cnpj}) • Chave ${chave.slice(0, 12)}...`
  };
}

function extrairTagXml(bloco: string, tag: string): string {
  const re = new RegExp(`<(?:[a-zA-Z0-9_]+:)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${tag}>`, 'i');
  const m = bloco.match(re);
  return m ? m[1].trim() : '';
}

function mapearTPagNfe(tPag: string): string {
  const map: Record<string, string> = {
    '01': 'Dinheiro',
    '03': 'Cartão Crédito',
    '04': 'Cartão Débito',
    '14': 'A Prazo',
    '15': 'Boleto',
    '17': 'PIX'
  };
  return map[tPag.trim()] || 'Dinheiro';
}

export function parseXmlNfe(xmlTexto: string): DocumentoFiscalLido | null {
  const xml = String(xmlTexto || '').trim();
  if (!xml || !/<(?:[a-zA-Z0-9_]+:)?(nfeProc|NFe|infNFe)/i.test(xml)) return null;

  const emitBloco = extrairTagXml(xml, 'emit');
  const ideBloco = extrairTagXml(xml, 'ide');
  const totalBloco = extrairTagXml(xml, 'ICMSTot');
  const cobrBloco = extrairTagXml(xml, 'cobr');
  const pagBloco = extrairTagXml(xml, 'pag');

  const fornecedor = extrairTagXml(emitBloco, 'xNome') || extrairTagXml(emitBloco, 'xFant');
  const cnpjRaw = extrairTagXml(emitBloco, 'CNPJ');
  const numeroNf = extrairTagXml(ideBloco, 'nNF');
  const idMatch = xml.match(/Id=["']NFe(\d{44})["']/i);
  const chaveAcesso = idMatch ? idMatch[1] : extrairTagXml(xml, 'chNFe');
  const valorTotal = parseFloat(extrairTagXml(totalBloco, 'vNF')) || undefined;
  const vencimento = extrairTagXml(cobrBloco, 'dVenc') || undefined;
  const tPag = extrairTagXml(pagBloco, 'tPag');
  const formaPagamento = vencimento && !tPag ? 'Boleto' : tPag ? mapearTPagNfe(tPag) : undefined;

  const itens: ItemDocumentoFiscal[] = [];
  const detRe = /<(?:[a-zA-Z0-9_]+:)?det\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?det>/gi;
  let m: RegExpExecArray | null;
  while ((m = detRe.exec(xml)) !== null) {
    const prodBloco = extrairTagXml(m[1], 'prod');
    const nome = extrairTagXml(prodBloco, 'xProd');
    const quantidade = parseFloat(extrairTagXml(prodBloco, 'qCom')) || 1;
    const valorUnitario = parseFloat(extrairTagXml(prodBloco, 'vUnCom')) || 0;
    const valorProd = parseFloat(extrairTagXml(prodBloco, 'vProd')) || Number((quantidade * valorUnitario).toFixed(2));
    const eanRaw = extrairTagXml(prodBloco, 'cEAN');
    const ean = eanRaw && eanRaw.toUpperCase() !== 'SEM GTIN' ? eanRaw : undefined;
    if (nome) {
      itens.push({ nome, quantidade, valorUnitario, valorTotal: valorProd, ean });
    }
  }

  return {
    tipo: 'XML_NFE',
    fornecedor: fornecedor || undefined,
    cnpj: cnpjRaw ? formatarCnpj(cnpjRaw) : undefined,
    numeroNf: numeroNf || undefined,
    chaveAcesso: chaveAcesso || undefined,
    descricao: `NF ${numeroNf || ''} ${fornecedor || ''}`.trim(),
    valor: valorTotal,
    vencimento,
    formaPagamento,
    categoriaSugerida: 'Fornecedores',
    codigoOriginal: chaveAcesso || numeroNf || 'XML_NFE',
    resumo: `XML NF ${numeroNf || ''} • ${fornecedor || 'Emitente'} (${itens.length} item(ns))`.trim(),
    itens
  };
}

export function interpretarCodigoDocumento(
  raw: string,
  historicoFornecedores?: Array<{ nome: string; obs?: string }>,
  dataRef: Date = new Date()
): DocumentoFiscalLido {
  const limpo = String(raw || '').trim();
  if (limpo.startsWith('<')) {
    const xml = parseXmlNfe(limpo);
    if (xml) return xml;
  }
  const pix = parsePixEmv(limpo);
  if (pix) return pix;
  const conc = parseBoletoConcessionaria(limpo);
  if (conc) return conc;
  const nfe = parseChaveNfe(limpo, historicoFornecedores);
  if (nfe) return nfe;
  const boleto = parseBoletoBancario(limpo, dataRef);
  if (boleto) return boleto;

  return {
    tipo: 'CODIGO_DESCONHECIDO',
    codigoOriginal: limpo,
    resumo: `Código lido: ${limpo.slice(0, 60)}`
  };
}
