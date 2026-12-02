import type { EntradaWebhook } from './types.ts';

export const MAX_WEBHOOK_BYTES = 512 * 1024; // 512 KB
export const MAX_INPUT_TEXT_LENGTH = 2000;
export const MAX_NAME_LENGTH = 120;

export type EnvGetter = (key: string) => string | undefined;

export interface SecretCheckResult {
  ok: boolean;
  status: number;
  error?: string;
}

export interface PayloadParseResult {
  ok: boolean;
  status: number;
  body?: Record<string, unknown>;
  error?: string;
}

function defaultGetEnv(key: string): string | undefined {
  const denoGlobal = (globalThis as { Deno?: { env?: { get?: (k: string) => string | undefined } } }).Deno;
  if (denoGlobal?.env && typeof denoGlobal.env.get === 'function') {
    return denoGlobal.env.get(key);
  }
  return undefined;
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

/**
 * Valida o header de segredo do webhook apenas quando o respectivo secret
 * estiver configurado no ambiente, preservando compatibilidade com tenants
 * que ainda não configuraram token de webhook.
 */
export function verificarSecretWebhook(
  req: Request,
  canal: string,
  getEnv: EnvGetter = defaultGetEnv
): SecretCheckResult {
  const canalNorm = String(canal || '').trim().toLowerCase();
  const botSecret = String(getEnv('BOT_WEBHOOK_SECRET') || '').trim();
  const telegramSecret = String(getEnv('TELEGRAM_WEBHOOK_SECRET') || '').trim();

  const expectedSecret = canalNorm === 'telegram' ? telegramSecret || botSecret : botSecret;
  if (!expectedSecret) {
    return { ok: true, status: 200 };
  }

  const providedSecret =
    canalNorm === 'telegram'
      ? req.headers.get('x-telegram-bot-api-secret-token') || req.headers.get('x-webhook-secret') || ''
      : req.headers.get('x-webhook-secret') || '';

  if (!providedSecret.trim() || !timingSafeEqualStrings(providedSecret.trim(), expectedSecret)) {
    return {
      ok: false,
      status: 401,
      error: 'Webhook secret inválido ou ausente.'
    };
  }

  return { ok: true, status: 200 };
}

/**
 * Lê e faz o parsing defensivo do corpo JSON respeitando MAX_WEBHOOK_BYTES.
 */
export async function parsearPayloadWebhookSeguro(
  req: Request,
  maxBytes: number = MAX_WEBHOOK_BYTES
): Promise<PayloadParseResult> {
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Payload excede o limite máximo de ${maxBytes} bytes.`
      };
    }
  }

  let rawText = '';
  try {
    rawText = await req.text();
  } catch (err) {
    console.warn('[bot-pedidos] Falha ao ler corpo da requisição:', err);
    return { ok: false, status: 400, error: 'Não foi possível ler o corpo da requisição.' };
  }

  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: `Payload excede o limite máximo de ${maxBytes} bytes.`
    };
  }

  if (!rawText.trim()) {
    return { ok: false, status: 400, error: 'Payload JSON vazio.' };
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'Payload JSON deve ser um objeto válido.' };
    }
    return { ok: true, status: 200, body: parsed as Record<string, unknown> };
  } catch (err) {
    console.warn('[bot-pedidos] Payload JSON inválido no webhook:', err);
    return { ok: false, status: 400, error: 'JSON inválido.' };
  }
}

/**
 * Remove caracteres de controle perigosos (preservando quebras de linha) e
 * aplica truncamento seguro para evitar textos gigantes.
 */
export function sanitizarTextoEntrada(texto: string, maxLength: number = MAX_INPUT_TEXT_LENGTH): string {
  const normalizado = String(texto ?? '')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  if (maxLength > 0 && normalizado.length > maxLength) {
    return normalizado.slice(0, maxLength).trim();
  }
  return normalizado;
}

/**
 * Sanitiza os campos textuais extraídos do webhook antes do processamento.
 */
export function sanitizarEntradaWebhook(entrada: EntradaWebhook): EntradaWebhook {
  return {
    ...entrada,
    chatId: sanitizarTextoEntrada(entrada.chatId, 128),
    msgId: sanitizarTextoEntrada(entrada.msgId, 128),
    nome: sanitizarTextoEntrada(entrada.nome, MAX_NAME_LENGTH) || 'Cliente',
    telefone: sanitizarTextoEntrada(entrada.telefone, 32),
    texto: sanitizarTextoEntrada(entrada.texto, MAX_INPUT_TEXT_LENGTH),
    localizacaoLink: entrada.localizacaoLink ? sanitizarTextoEntrada(entrada.localizacaoLink, 512) : undefined,
    comprovante: entrada.comprovante ? sanitizarTextoEntrada(entrada.comprovante, 512) : undefined
  };
}
