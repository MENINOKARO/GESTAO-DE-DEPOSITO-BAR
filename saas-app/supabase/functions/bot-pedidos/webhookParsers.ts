import type { EntradaWebhook } from './types.ts';

export function moeda(v: number): string {
  return `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
}

export function extrairTextoTelegram(body: Record<string, unknown>): {
  msgId: string;
  chatId: string;
  nome: string;
  telefone: string;
  texto: string;
  localizacaoLink?: string;
  comprovante?: string;
  fromMe?: boolean;
} | null {
  const msg = (body.message || body.edited_message) as Record<string, unknown> | undefined;
  if (!msg) return null;
  const chat = msg.chat as { id?: number | string; first_name?: string; username?: string } | undefined;
  const from = msg.from as { first_name?: string; username?: string } | undefined;
  if (!chat?.id) return null;
  const loc = msg.location as { latitude?: number; longitude?: number } | undefined;
  const locLink =
    loc?.latitude !== undefined && loc?.longitude !== undefined
      ? `https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`
      : undefined;
  const photos = Array.isArray(msg.photo) ? (msg.photo as Array<{ file_id?: string }>) : [];
  const doc = msg.document as { file_id?: string; file_name?: string } | undefined;
  const compId =
    photos.length > 0
      ? `tg_photo:${photos[photos.length - 1]?.file_id || ''}`
      : doc?.file_id
      ? `tg_doc:${doc.file_id}${doc.file_name ? ` (${doc.file_name})` : ''}`
      : undefined;
  const textoBase = String(msg.text || msg.caption || '').trim();
  const textoFinal = textoBase || locLink || (compId ? '[COMPROVANTE_PIX]' : '');
  if (!textoFinal) return null;
  return {
    msgId: `TG_${String(msg.message_id || '')}`,
    chatId: String(chat.id),
    nome: String(from?.first_name || chat.first_name || from?.username || 'Cliente'),
    telefone: '',
    texto: textoFinal,
    localizacaoLink: locLink,
    comprovante: compId
  };
}

export function extrairTextoEvolution(body: Record<string, unknown>): {
  msgId: string;
  chatId: string;
  nome: string;
  telefone: string;
  texto: string;
  localizacaoLink?: string;
  comprovante?: string;
  fromMe?: boolean;
} | null {
  const event = String(body.event || '').toLowerCase();
  if (event && !event.includes('messages.upsert')) return null;

  const data = (body.data || body) as Record<string, unknown>;
  const key = data.key as {
    id?: string;
    remoteJid?: string;
    remoteJidAlt?: string;
    senderPn?: string;
    fromMe?: boolean;
  } | undefined;
  if (!key?.remoteJid) return null;
  if (key.remoteJid.endsWith('@g.us') || key.remoteJid.includes('status@broadcast')) return null;

  const targetJid =
    key.remoteJid.endsWith('@lid') && (key.remoteJidAlt || key.senderPn)
      ? String(key.remoteJidAlt || key.senderPn)
      : key.remoteJid;

  const message = (data.message || {}) as Record<string, unknown>;
  const ext = message.extendedTextMessage as { text?: string } | undefined;
  const imgMsg = message.imageMessage as { caption?: string; url?: string } | undefined;
  const docMsg = message.documentMessage as { caption?: string; fileName?: string; url?: string } | undefined;
  const locMsg = message.locationMessage as { degreesLatitude?: number; degreesLongitude?: number } | undefined;
  const locLink =
    locMsg?.degreesLatitude !== undefined && locMsg?.degreesLongitude !== undefined
      ? `https://www.google.com/maps?q=${locMsg.degreesLatitude},${locMsg.degreesLongitude}`
      : undefined;
  const comprovante = imgMsg
    ? `WhatsApp Imagem${imgMsg.url ? `: ${imgMsg.url}` : ''}`
    : docMsg
    ? `WhatsApp Documento${docMsg.fileName ? ` (${docMsg.fileName})` : ''}${docMsg.url ? `: ${docMsg.url}` : ''}`
    : undefined;

  const texto = String(
    message.conversation ||
      ext?.text ||
      imgMsg?.caption ||
      docMsg?.caption ||
      (message as { text?: string }).text ||
      locLink ||
      (comprovante ? '[COMPROVANTE_PIX]' : '')
  ).trim();
  if (!texto) return null;

  if (key.fromMe && !texto.toLowerCase().includes('finalizar contato')) {
    return null;
  }

  const telefone = targetJid.replace(/@.*/, '');
  return {
    msgId: `EVO_${String(key.id || '')}`,
    chatId: targetJid,
    nome: String(data.pushName || 'Cliente'),
    telefone,
    texto,
    localizacaoLink: locLink,
    comprovante,
    fromMe: Boolean(key.fromMe)
  };
}

export function telefonesBrEquivalentes(aRaw: string, bRaw: string): boolean {
  let a = String(aRaw || '').replace(/\D/g, '');
  let b = String(bRaw || '').replace(/\D/g, '');
  if (!a || !b || a.length < 8 || b.length < 8) return false;
  if (a.startsWith('55') && a.length > 11) a = a.slice(2);
  if (b.startsWith('55') && b.length > 11) b = b.slice(2);
  if (a === b || a.endsWith(b) || b.endsWith(a)) return true;
  if (a.length >= 10 && b.length >= 10) {
    return a.slice(0, 2) === b.slice(0, 2) && a.slice(-8) === b.slice(-8);
  }
  return a.slice(-8) === b.slice(-8);
}

export function lerEstadoSessao(cfgMap: Map<string, string>, stateKey: string): { state: import('./types.ts').BotSessionState | null } {
  const rawState = cfgMap.get(stateKey);
  if (!rawState) return { state: null };
  try {
    const parsed = JSON.parse(rawState) as import('./types.ts').BotSessionState;
    if (Date.now() - parsed.updatedAt < 30 * 60 * 1000) return { state: parsed };
  } catch (err) {
    console.warn('[bot-pedidos] Falha ao parsear estado da sessão:', err);
  }
  return { state: null };
}
