import { getSupabaseConfig } from './supabaseClient';

export interface EvolutionEmpresaConfig {
  url: string;
  instance: string;
  apiKey: string;
}

export function getWebhookBotPedidosUrl(empresaId: string, canal: 'evolution' | 'telegram'): string {
  const supa = getSupabaseConfig().url.replace(/\/+$/, '');
  return `${supa}/functions/v1/bot-pedidos?canal=${canal}&empresa_id=${encodeURIComponent(empresaId)}`;
}

async function fetchComTimeout(url: string, init: RequestInit, timeoutMs = 20000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

export async function acordarEvolutionServer(baseUrl: string, apiKey?: string): Promise<boolean> {
  const urlLimpa = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!urlLimpa) return false;
  const endpoint = apiKey
    ? `${urlLimpa}/instance/fetchInstances`
    : `${urlLimpa}/`;
  const headers: Record<string, string> = apiKey ? { apikey: apiKey.trim() } : {};

  for (let tentativa = 0; tentativa < 4; tentativa++) {
    try {
      const resp = await fetchComTimeout(endpoint, { method: 'GET', headers }, 20000);
      if (resp.status < 500) return true;
    } catch (err) {
      console.warn(`[whatsappEvolutionService] Cold start tentativa ${tentativa + 1}:`, err);
    }
    if (tentativa < 3) {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  return false;
}

export async function obterEstadoConexaoEvolution(
  cfg: EvolutionEmpresaConfig
): Promise<'open' | 'connecting' | 'close' | 'unknown'> {
  const baseUrl = cfg.url.trim().replace(/\/+$/, '');
  const instance = cfg.instance.trim();
  const apiKey = cfg.apiKey.trim();
  if (!baseUrl || !instance || !apiKey) return 'unknown';
  try {
    const resp = await fetchComTimeout(
      `${baseUrl}/instance/connectionState/${encodeURIComponent(instance)}`,
      { method: 'GET', headers: { apikey: apiKey } },
      12000
    );
    if (!resp.ok) return 'unknown';
    const data = (await resp.json().catch(() => ({}))) as {
      instance?: { state?: string };
      state?: string;
    };
    const st = String(data.instance?.state || data.state || '').toLowerCase().trim();
    if (st === 'open' || st === 'connecting' || st === 'close') return st;
    return 'unknown';
  } catch (err) {
    console.warn('[whatsappEvolutionService] Falha ao consultar connectionState:', err);
    return 'unknown';
  }
}

async function reiniciarInstanciaEvolution(
  baseUrl: string,
  instance: string,
  apiKey: string
): Promise<void> {
  try {
    await fetchComTimeout(
      `${baseUrl}/instance/restart/${encodeURIComponent(instance)}`,
      { method: 'PUT', headers: { apikey: apiKey } },
      12000
    );
  } catch (err) {
    console.warn('[whatsappEvolutionService] Falha ao reiniciar instância Evolution:', err);
  }
}

export async function resetarInstanciaEvolution(
  cfg: EvolutionEmpresaConfig,
  empresaId: string
): Promise<{ ok: boolean; qrcodeBase64?: string; conectado?: boolean; msg: string }> {
  const baseUrl = cfg.url.trim().replace(/\/+$/, '');
  const instance = cfg.instance.trim();
  const apiKey = cfg.apiKey.trim();
  if (!baseUrl || !instance || !apiKey) {
    return { ok: false, msg: 'Informe URL da Evolution API, Nome da Instância e API Key.' };
  }

  try {
    await acordarEvolutionServer(baseUrl, apiKey);
    await fetchComTimeout(
      `${baseUrl}/instance/logout/${encodeURIComponent(instance)}`,
      { method: 'DELETE', headers: { apikey: apiKey } },
      12000
    ).catch((err) => {
      console.warn('[whatsappEvolutionService] logout antes do reset:', err);
      return null;
    });
    await fetchComTimeout(
      `${baseUrl}/instance/delete/${encodeURIComponent(instance)}`,
      { method: 'DELETE', headers: { apikey: apiKey } },
      12000
    ).catch((err) => {
      console.warn('[whatsappEvolutionService] delete antes do reset:', err);
      return null;
    });
    await new Promise((r) => setTimeout(r, 1200));
    return await criarOuConectarInstanciaEvolution(cfg, empresaId);
  } catch (err) {
    console.warn('[whatsappEvolutionService] Erro ao resetar instância Evolution:', err);
    return { ok: false, msg: 'Erro ao resetar sessão na Evolution API.' };
  }
}

export async function criarOuConectarInstanciaEvolution(
  cfg: EvolutionEmpresaConfig,
  empresaId: string
): Promise<{ ok: boolean; qrcodeBase64?: string; conectado?: boolean; msg: string }> {
  const baseUrl = cfg.url.trim().replace(/\/+$/, '');
  const instance = cfg.instance.trim();
  const apiKey = cfg.apiKey.trim();
  if (!baseUrl || !instance || !apiKey) {
    return { ok: false, msg: 'Informe URL da Evolution API, Nome da Instância e API Key.' };
  }

  const webhookUrl = getWebhookBotPedidosUrl(empresaId, 'evolution');

  try {
    // 0. Acorda servidor caso esteja em cold start / dormindo (sem precisar clicar em Testar antes)
    const acordou = await acordarEvolutionServer(baseUrl, apiKey);
    if (!acordou) {
      return {
        ok: false,
        msg: 'Servidor Evolution no Render ainda está iniciando ou inacessível. Aguarde alguns segundos e tente novamente.'
      };
    }

    // 0.1 Se já estiver conectado, retorna imediatamente sem invalidar a sessão
    const estadoAtual = await obterEstadoConexaoEvolution(cfg);
    if (estadoAtual === 'open') {
      return { ok: true, conectado: true, msg: `WhatsApp (${instance}) já está conectado!` };
    }

    // 1. Garante que a instância existe (ignora 403/409 caso já exista)
    await fetchComTimeout(
      `${baseUrl}/instance/create`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: apiKey },
        body: JSON.stringify({
          instanceName: instance,
          qrcode: true,
          integration: 'WHATSAPP-BAILEYS'
        })
      },
      20000
    ).catch((err) => {
      console.warn('[whatsappEvolutionService] instance/create (esperado se já existir):', err);
      return null;
    });

    // 2. Configura webhook apontando para bot-pedidos (formato Evolution API v2)
    await fetchComTimeout(
      `${baseUrl}/webhook/set/${encodeURIComponent(instance)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: apiKey },
        body: JSON.stringify({
          webhook: {
            enabled: true,
            url: webhookUrl,
            byEvents: false,
            base64: false,
            events: ['MESSAGES_UPSERT']
          }
        })
      },
      15000
    ).catch((err) => {
      console.warn('[whatsappEvolutionService] webhook/set aviso:', err);
      return null;
    });

    // 3. Solicita QR Code com polling (Baileys costuma retornar count: 0 na 1ª chamada)
    let ultimoMsg = '';
    for (let tentativa = 0; tentativa < 6; tentativa++) {
      const connResp = await fetchComTimeout(
        `${baseUrl}/instance/connect/${encodeURIComponent(instance)}`,
        { method: 'GET', headers: { apikey: apiKey } },
        20000
      );
      const connJson = (await connResp.json().catch(() => ({}))) as {
        base64?: string;
        code?: string;
        instance?: { state?: string };
        message?: string;
      };

      if (connJson.instance?.state === 'open') {
        return { ok: true, conectado: true, msg: `WhatsApp (${instance}) já está conectado!` };
      }

      if (connJson.base64) {
        return {
          ok: true,
          qrcodeBase64: connJson.base64,
          msg: 'QR Code gerado! Abra o WhatsApp no celular → Dispositivos Conectados → Ler QR Code.'
        };
      }

      ultimoMsg = connJson.message || '';

      // Se após 3 tentativas ainda não gerou QR (sessão travada em connecting), reinicia a instância
      if (tentativa === 2) {
        await reiniciarInstanciaEvolution(baseUrl, instance, apiKey);
      }

      if (tentativa < 5) {
        await new Promise((r) => setTimeout(r, 2500));
      }
    }

    return {
      ok: false,
      msg: ultimoMsg || 'Não foi possível gerar o QR Code agora (sessão Baileys ocupada ou versão desatualizada no servidor Evolution).'
    };
  } catch (err) {
    console.warn('[whatsappEvolutionService] Erro ao conectar Evolution API:', err);
    return { ok: false, msg: 'Erro de rede ao conectar com a Evolution API.' };
  }
}

export async function enviarTesteWhatsAppEvolution(
  cfg: EvolutionEmpresaConfig,
  numeroDestino: string,
  nomeEmpresa: string
): Promise<{ ok: boolean; msg: string }> {
  const baseUrl = cfg.url.trim().replace(/\/+$/, '');
  const instance = cfg.instance.trim();
  const apiKey = cfg.apiKey.trim();
  const digits = numeroDestino.replace(/\D/g, '');
  if (!baseUrl || !instance || !apiKey || !digits) {
    return { ok: false, msg: 'Preencha os dados da Evolution API e um número de destino.' };
  }
  const numero = digits.startsWith('55') ? digits : `55${digits}`;

  try {
    await acordarEvolutionServer(baseUrl, apiKey);

    const payloadTexto = JSON.stringify({
      number: numero,
      text: `✅ Teste de integração WhatsApp — ${nomeEmpresa} (MK Gestão de Negócios 360°)`
    });

    let resp = await fetchComTimeout(
      `${baseUrl}/message/sendText/${encodeURIComponent(instance)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: apiKey },
        body: payloadTexto
      },
      20000
    );
    if (!resp.ok && resp.status >= 500) {
      await new Promise((r) => setTimeout(r, 2000));
      resp = await fetchComTimeout(
        `${baseUrl}/message/sendText/${encodeURIComponent(instance)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: apiKey },
          body: payloadTexto
        },
        20000
      );
    }
    if (!resp.ok) {
      return { ok: false, msg: `Evolution API retornou HTTP ${resp.status}.` };
    }
    return { ok: true, msg: 'Mensagem de teste enviada no WhatsApp com sucesso!' };
  } catch {
    return { ok: false, msg: 'Erro de rede ao enviar mensagem pela Evolution API.' };
  }
}

export async function registrarWebhookTelegramBotPedidos(
  botToken: string,
  empresaId: string
): Promise<{ ok: boolean; msg: string }> {
  const token = botToken.trim();
  if (!token) return { ok: false, msg: 'Informe o Bot Token do Telegram.' };
  const webhookUrl = getWebhookBotPedidosUrl(empresaId, 'telegram');
  try {
    const resp = await fetch(
      `https://api.telegram.org/bot${token}/setWebhook?url=${encodeURIComponent(webhookUrl)}`
    );
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, msg: data.description || 'Não foi possível ativar o webhook no Telegram.' };
    }
    return { ok: true, msg: 'Bot de Pedidos Delivery ativado no Telegram!' };
  } catch {
    return { ok: false, msg: 'Erro de rede ao configurar webhook do Telegram.' };
  }
}
