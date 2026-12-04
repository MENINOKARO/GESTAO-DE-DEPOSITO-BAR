/**
 * Utilitário para normalização de Chave PIX padrão Banco Central (BCB)
 * e geração do payload oficial PIX BR Code (EMVCo) + CRC16-CCITT.
 */

export type TipoChavePix = 'CPF' | 'CNPJ' | 'EMAIL' | 'TELEFONE' | 'ALEATORIA';

export function detectarTipoChavePix(chave: string): TipoChavePix {
  const c = String(chave || '').trim();
  if (!c) return 'CNPJ';
  if (c.includes('@')) return 'EMAIL';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) {
    return 'ALEATORIA';
  }
  const digitos = c.replace(/\D/g, '');
  if (digitos.length === 14) return 'CNPJ';
  if (c.startsWith('+55') || digitos.length === 10 || (digitos.length === 13 && digitos.startsWith('55'))) {
    return 'TELEFONE';
  }
  if (digitos.length === 11) {
    if (c.includes('.') && c.includes('-')) return 'CPF';
    return digitos.charAt(2) === '9' ? 'TELEFONE' : 'CPF';
  }
  return 'CNPJ';
}

export function formatarChavePixPorTipo(chave: string, tipo: TipoChavePix): string {
  const raw = String(chave || '');
  if (!raw.trim()) return '';
  if (tipo === 'EMAIL') {
    return raw.replace(/\s+/g, '').toLowerCase();
  }
  if (tipo === 'ALEATORIA') {
    return raw.replace(/[^0-9a-fA-F-]/g, '').toLowerCase().slice(0, 36);
  }
  const digitos = raw.replace(/\D/g, '');
  if (tipo === 'CPF') {
    const d = digitos.slice(0, 11);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  if (tipo === 'CNPJ') {
    const d = digitos.slice(0, 14);
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
    if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
    if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  // TELEFONE: input exibe apenas (DD) 9XXXX-XXXX (o prefixo +55 fica fixo fora da caixa)
  const temPlus55 = raw.trim().startsWith('+55');
  const semDdi =
    temPlus55 || (digitos.startsWith('55') && digitos.length >= 12) ? digitos.slice(2) : digitos;
  const d = semDdi.slice(0, 11);
  if (!d) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function normalizarChavePixBCB(chave: string, tipo?: TipoChavePix): string {
  const c = String(chave || '').trim();
  if (!c) return '';

  if (tipo === 'EMAIL') return c.replace(/\s+/g, '').toLowerCase();
  if (tipo === 'ALEATORIA') return c.toLowerCase();
  if (tipo === 'CPF') return c.replace(/\D/g, '').slice(0, 11);
  if (tipo === 'CNPJ') return c.replace(/\D/g, '').slice(0, 14);
  if (tipo === 'TELEFONE') {
    const dig = c.replace(/\D/g, '');
    const semDdi = c.startsWith('+55') || (dig.startsWith('55') && dig.length >= 12) ? dig.slice(2) : dig;
    return semDdi ? `+55${semDdi.slice(0, 11)}` : '';
  }

  if (c.includes('@')) return c.toLowerCase().trim();

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c);
  if (isUuid) return c.toLowerCase().trim();

  const digitos = c.replace(/\D/g, '');
  if (digitos.length === 14) return digitos;
  if (c.startsWith('+55')) return `+${digitos}`;
  if (digitos.length === 10) return `+55${digitos}`;

  if (digitos.length === 11) {
    if (c.includes('.') && c.includes('-')) return digitos;
    if (digitos.charAt(2) === '9') return `+55${digitos}`;
    return digitos;
  }

  return c;
}

export function normalizarTextoPix(texto: string, maxLen: number): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, maxLen);
}

function tlv(id: string, valor: string): string {
  const len = String(valor.length).padStart(2, '0');
  return `${id}${len}${valor}`;
}

function calcularCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function gerarPixCopiaCola(params: {
  chave: string;
  nomeRecebedor: string;
  cidade: string;
  valor?: number;
  txid?: string;
}): string {
  const chaveLimpa = normalizarChavePixBCB(params.chave);
  if (!chaveLimpa) return '';

  const nome = normalizarTextoPix(params.nomeRecebedor || 'DEPOSITO', 25) || 'DEPOSITO';
  const cidade = normalizarTextoPix(params.cidade || 'SALVADOR', 15) || 'SALVADOR';
  const txidLimpo =
    String(params.txid || '***')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9*]/g, '')
      .slice(0, 25) || '***';

  const merchantAccountInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', chaveLimpa);
  const valorNum = Number(params.valor) || 0;
  const campoValor = valorNum > 0 ? tlv('54', valorNum.toFixed(2)) : '';
  const additionalData = tlv('05', txidLimpo);

  const semCrc =
    tlv('00', '01') +
    tlv('26', merchantAccountInfo) +
    tlv('52', '0000') +
    tlv('53', '986') +
    campoValor +
    tlv('58', 'BR') +
    tlv('59', nome) +
    tlv('60', cidade) +
    tlv('62', additionalData) +
    '6304';

  return semCrc + calcularCrc16Ccitt(semCrc);
}
