import type { EntradaWebhook } from './types.ts';

export function formatarTelegramHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*([^*]+)\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export async function enviarRespostaTelegram(token: string, chatId: string, texto: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: formatarTelegramHtml(texto),
      parse_mode: 'HTML'
    })
  });
}

export async function enviarRespostaEvolution(
  baseUrl: string,
  instance: string,
  apiKey: string,
  remoteJid: string,
  texto: string
): Promise<void> {
  const url = `${baseUrl.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(instance)}`;
  const destino = remoteJid.endsWith('@lid') ? remoteJid : remoteJid.replace(/@.*/, '');
  await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: apiKey
    },
    body: JSON.stringify({
      number: destino,
      text: texto
    })
  });
}

export async function enviarLogoTelegram(token: string, chatId: string, logoUrl: string, caption: string): Promise<boolean> {
  const logo = String(logoUrl || '').trim();
  if (!logo) return false;
  try {
    if (logo.startsWith('data:image/')) {
      const match = logo.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) return false;
      const mime = match[1];
      const binStr = atob(match[2]);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('caption', caption);
      form.append('photo', new Blob([bytes], { type: mime }), 'logo.jpg');
      const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
      return r.ok;
    }
    if (logo.startsWith('http')) {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, photo: logo, caption })
      });
      return r.ok;
    }
  } catch {
    return false;
  }
  return false;
}

export async function enviarLogoEvolution(
  baseUrl: string,
  instance: string,
  apiKey: string,
  remoteJid: string,
  logoUrl: string,
  caption: string
): Promise<boolean> {
  const logo = String(logoUrl || '').trim();
  if (!logo) return false;
  try {
    const destino = remoteJid.endsWith('@lid') ? remoteJid : remoteJid.replace(/@.*/, '');
    const media = logo.startsWith('data:') ? logo.split(',')[1] || '' : logo;
    if (!media) return false;
    const r = await fetch(`${baseUrl.replace(/\/+$/, '')}/message/sendMedia/${encodeURIComponent(instance)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: apiKey },
      body: JSON.stringify({
        number: destino,
        mediatype: 'image',
        mimetype: 'image/jpeg',
        caption,
        media,
        fileName: 'logo.jpg'
      })
    });
    return r.ok;
  } catch {
    return false;
  }
}

export function criarRespondedores(
  canal: string,
  empresaId: string,
  empresa: Record<string, unknown>,
  cfgMap: Map<string, string>,
  body: Record<string, unknown>,
  entrada: EntradaWebhook,
  logoEmpresa: string
) {
  const responderLogo = async () => {
    if (!logoEmpresa) return;
    if (canal === 'telegram') {
      const tok = String(empresa.telegram_bot_token || '').trim();
      if (tok) await enviarLogoTelegram(tok, entrada.chatId, logoEmpresa, `${empresa.nome}`);
    } else {
      const evoRaw = cfgMap.get(`EVO_CFG_${empresaId}`);
      const masterRaw = cfgMap.get('SAAS_MASTER_CONFIG');
      const evo = evoRaw ? (JSON.parse(evoRaw) as Record<string, string>) : {};
      const master = masterRaw ? (JSON.parse(masterRaw) as Record<string, string>) : {};
      const baseUrl = evo.url || master.evolution_api_url || '';
      const instance = String(body.instance || evo.instance || master.evolution_instancia_padrao || '');
      const apiKey = evo.apiKey || master.evolution_api_key || '';
      if (baseUrl && instance && apiKey) {
        await enviarLogoEvolution(baseUrl, instance, apiKey, entrada.chatId, logoEmpresa, `${empresa.nome}`);
      }
    }
  };

  const responder = async (mensagem: string) => {
    if (canal === 'telegram') {
      const tok = String(empresa.telegram_bot_token || '').trim();
      if (tok) await enviarRespostaTelegram(tok, entrada.chatId, mensagem);
    } else {
      const evoRaw = cfgMap.get(`EVO_CFG_${empresaId}`);
      const masterRaw = cfgMap.get('SAAS_MASTER_CONFIG');
      const evo = evoRaw ? (JSON.parse(evoRaw) as Record<string, string>) : {};
      const master = masterRaw ? (JSON.parse(masterRaw) as Record<string, string>) : {};
      const baseUrl = evo.url || master.evolution_api_url || '';
      const instance = String(body.instance || evo.instance || master.evolution_instancia_padrao || '');
      const apiKey = evo.apiKey || master.evolution_api_key || '';
      if (baseUrl && instance && apiKey) {
        await enviarRespostaEvolution(baseUrl, instance, apiKey, entrada.chatId, mensagem);
      }
    }
  };

  return { responder, responderLogo };
}

export function dispararSyncPlanilhaBot(cfgMap: Map<string, string>, empresa: Record<string, unknown>, empresaId: string): void {
  const webappUrl = cfgMap.get('WEBAPP_URL') || String(empresa.webapp_url || '');
  if (webappUrl && webappUrl.startsWith('http')) {
    void fetch(webappUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'SYNC_SUPABASE_TO_SHEET', empresa_id: empresaId })
    }).catch((err) => console.warn('[bot-pedidos] Falha no sync planilha:', err));
  }
}
