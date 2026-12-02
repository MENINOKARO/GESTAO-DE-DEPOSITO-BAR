import { describe, expect, it, vi } from 'vitest';
import {
  MAX_INPUT_TEXT_LENGTH,
  MAX_WEBHOOK_BYTES,
  parsearPayloadWebhookSeguro,
  sanitizarEntradaWebhook,
  sanitizarTextoEntrada,
  verificarSecretWebhook
} from '../../../supabase/functions/bot-pedidos/securityGuards';

function criarRequestJson(
  body: string,
  headers: Record<string, string> = {}
): Request {
  return new Request('https://example.supabase.co/functions/v1/bot-pedidos?empresa_id=emp-1', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body
  });
}

describe('securityGuards - parsearPayloadWebhookSeguro', () => {
  it('aceita payload JSON válido dentro do limite', async () => {
    const req = criarRequestJson(JSON.stringify({ event: 'messages.upsert', data: { pushName: 'Maria' } }));
    const res = await parsearPayloadWebhookSeguro(req);

    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ event: 'messages.upsert', data: { pushName: 'Maria' } });
  });

  it('rejeita payload gigante pelo Content-Length ou pelo tamanho real em bytes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const reqHeader = criarRequestJson(JSON.stringify({ ok: true }), {
      'content-length': String(MAX_WEBHOOK_BYTES + 1)
    });
    const resHeader = await parsearPayloadWebhookSeguro(reqHeader);
    expect(resHeader.ok).toBe(false);
    expect(resHeader.status).toBe(413);

    const textoGigante = 'a'.repeat(1024);
    const reqBody = criarRequestJson(JSON.stringify({ texto: textoGigante }));
    const resBody = await parsearPayloadWebhookSeguro(reqBody, 256);
    expect(resBody.ok).toBe(false);
    expect(resBody.status).toBe(413);
    warnSpy.mockRestore();
  });

  it('rejeita JSON malformado, vazio ou não-objeto', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const resInvalido = await parsearPayloadWebhookSeguro(criarRequestJson('{invalido'));
    expect(resInvalido.ok).toBe(false);
    expect(resInvalido.status).toBe(400);

    const resVazio = await parsearPayloadWebhookSeguro(criarRequestJson('   '));
    expect(resVazio.ok).toBe(false);
    expect(resVazio.status).toBe(400);

    const resArray = await parsearPayloadWebhookSeguro(criarRequestJson('[1, 2, 3]'));
    expect(resArray.ok).toBe(false);
    expect(resArray.status).toBe(400);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });
});

describe('securityGuards - verificarSecretWebhook', () => {
  it('não bloqueia webhooks quando nenhum secret está configurado no ambiente', () => {
    const envVazio = () => undefined;
    const reqEvo = criarRequestJson('{}');
    const reqTg = criarRequestJson('{}');

    expect(verificarSecretWebhook(reqEvo, 'evolution', envVazio)).toEqual({ ok: true, status: 200 });
    expect(verificarSecretWebhook(reqTg, 'telegram', envVazio)).toEqual({ ok: true, status: 200 });
  });

  it('rejeita secret inválido ou ausente quando BOT_WEBHOOK_SECRET está configurado', () => {
    const env = (key: string) => (key === 'BOT_WEBHOOK_SECRET' ? 'segredo-super-forte' : undefined);

    const semHeader = criarRequestJson('{}');
    expect(verificarSecretWebhook(semHeader, 'evolution', env)).toMatchObject({
      ok: false,
      status: 401
    });

    const headerErrado = criarRequestJson('{}', { 'x-webhook-secret': 'segredo-errado' });
    expect(verificarSecretWebhook(headerErrado, 'evolution', env)).toMatchObject({
      ok: false,
      status: 401
    });

    const headerCorreto = criarRequestJson('{}', { 'x-webhook-secret': 'segredo-super-forte' });
    expect(verificarSecretWebhook(headerCorreto, 'evolution', env)).toEqual({ ok: true, status: 200 });
  });

  it('valida x-telegram-bot-api-secret-token quando TELEGRAM_WEBHOOK_SECRET está configurado', () => {
    const env = (key: string) => (key === 'TELEGRAM_WEBHOOK_SECRET' ? 'tg-token-123' : undefined);

    const semHeader = criarRequestJson('{}');
    expect(verificarSecretWebhook(semHeader, 'telegram', env).status).toBe(401);

    const tokenErrado = criarRequestJson('{}', { 'x-telegram-bot-api-secret-token': 'tg-token-999' });
    expect(verificarSecretWebhook(tokenErrado, 'telegram', env).status).toBe(401);

    const tokenCorreto = criarRequestJson('{}', { 'x-telegram-bot-api-secret-token': 'tg-token-123' });
    expect(verificarSecretWebhook(tokenCorreto, 'telegram', env)).toEqual({ ok: true, status: 200 });
  });
});

describe('securityGuards - sanitização de entrada', () => {
  it('remove caracteres de controle preservando quebras de linha e faz truncamento seguro', () => {
    const sujo = '  Olá\u0000 mundo\u0007!\r\nQuero 2x Água\u001B[31m\u007F  ';
    expect(sanitizarTextoEntrada(sujo)).toBe('Olá mundo!\nQuero 2x Água[31m');

    const gigante = 'X'.repeat(MAX_INPUT_TEXT_LENGTH + 500);
    const truncado = sanitizarTextoEntrada(gigante);
    expect(truncado.length).toBe(MAX_INPUT_TEXT_LENGTH);
  });

  it('sanitiza campos de EntradaWebhook e aplica fallback em nome vazio', () => {
    const limpa = sanitizarEntradaWebhook({
      chatId: '5511999998888@s.whatsapp.net\u0000',
      msgId: 'EVO_123\u0007',
      nome: '\u0000\u001F',
      telefone: '5511999998888',
      texto: 'Pedido\u0000 teste\nLinha 2'
    });

    expect(limpa).toEqual({
      chatId: '5511999998888@s.whatsapp.net',
      msgId: 'EVO_123',
      nome: 'Cliente',
      telefone: '5511999998888',
      texto: 'Pedido teste\nLinha 2',
      localizacaoLink: undefined,
      comprovante: undefined
    });
  });
});
