import QRCode from 'qrcode';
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

async function extrairQrDataUrl(base64?: string, code?: string): Promise<string> {
  const b64 = String(base64 || '').trim();
  if (b64) return b64;
  const rawCode = String(code || '').trim();
  if (!rawCode) return '';
  try {
    return await QRCode.toDataURL(rawCode, { width: 280, margin: 1 });
  } catch (err) {
    console.warn('[whatsappEvolutionService] Falha ao converter connJson.code para QR DataURL:', err);
    return '';
  }
}

export async function acordarEvolutionServer(
  baseUrl: string,
  apiKey?: string,
  onStatus?: (msg: string) => void
): Promise<boolean> {
  const urlLimpa = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!urlLimpa) return false;
  const endpoint = apiKey
    ? `${urlLimpa}/instance/fetchInstances`
    : `${urlLimpa}/`;
  const headers: Record<string, string> = apiKey ? { apikey: apiKey.trim() } : {};
  const backoffsMs = [2000, 2500, 3000, 3500, 4000, 4500, 5000];

  for (let tentativa = 0; tentativa < 8; tentativa++) {
    if (tentativa > 0) {
      onStatus?.(`Acordando servidor Evolution (tentativa ${tentativa + 1}/8)...`);
    }
    try {
      const resp = await fetchComTimeout(endpoint, { method: 'GET', headers }, 20000);
      if (resp.ok || resp.status === 401) return true;
      console.warn(
        `[whatsappEvolutionService] Cold start tentativa ${tentativa + 1}/8 retornou HTTP ${resp.status}`
      );
    } catch (err) {
      console.warn(`[whatsappEvolutionService] Cold start tentativa ${tentativa + 1}/8:`, err);
    }
    if (tentativa < 7) {
      await new Promise((r) => setTimeout(r, backoffsMs[tentativa] ?? 5000));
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
): Promise<boolean> {
  const endpoint = `${baseUrl}/instance/restart/${encodeURIComponent(instance)}`;
  try {
    let resp = await fetchComTimeout(
      endpoint,
      { method: 'POST', headers: { apikey: apiKey } },
      12000
    );
    if (resp.status === 404) {
      resp = await fetchComTimeout(
        endpoint,
        { method: 'PUT', headers: { apikey: apiKey } },
        12000
      );
    }
    if (!resp.ok) {
      console.warn(
        `[whatsappEvolutionService] Falha ao reiniciar instância Evolution (HTTP ${resp.status})`
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[whatsappEvolutionService] Falha ao reiniciar instância Evolution:', err);
    return false;
  }
}

async function criarInstanciaEvolution(
  baseUrl: string,
  instance: string,
  apiKey: string
): Promise<{ qrDataUrl: string }> {
  try {
    const resp = await fetchComTimeout(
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
    );
    if (!resp.ok) {
      console.warn(`[whatsappEvolutionService] instance/create HTTP ${resp.status}`);
      return { qrDataUrl: '' };
    }
    const json = (await resp.json().catch(() => ({}))) as {
      base64?: string;
      code?: string;
      qrcode?: { base64?: string; code?: string };
    };
    const qrDataUrl = await extrairQrDataUrl(
      json.qrcode?.base64 || json.base64,
      json.qrcode?.code || json.code
    );
    return { qrDataUrl };
  } catch (err) {
    console.warn('[whatsappEvolutionService] instance/create (esperado se já existir):', err);
    return { qrDataUrl: '' };
  }
}

async function configurarWebhookEvolution(
  baseUrl: string,
  instance: string,
  apiKey: string,
  webhookUrl: string
): Promise<void> {
  try {
    const resp = await fetchComTimeout(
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
    );
    if (!resp.ok) {
      console.warn(`[whatsappEvolutionService] webhook/set retornou HTTP ${resp.status}`);
    }
  } catch (err) {
    console.warn('[whatsappEvolutionService] webhook/set aviso:', err);
  }
}

export async function resetarInstanciaEvolution(
  cfg: EvolutionEmpresaConfig,
  empresaId: string,
  onStatus?: (msg: string) => void
): Promise<{ ok: boolean; qrcodeBase64?: string; conectado?: boolean; msg: string }> {
  const baseUrl = cfg.url.trim().replace(/\/+$/, '');
  const instance = cfg.instance.trim();
  const apiKey = cfg.apiKey.trim();
  if (!baseUrl || !instance || !apiKey) {
    return { ok: false, msg: 'Informe URL da Evolution API, Nome da Instância e API Key.' };
  }

  try {
    onStatus?.('Acordando servidor Evolution...');
    await acordarEvolutionServer(baseUrl, apiKey, onStatus);
    onStatus?.('Removendo sessão anterior...');
    const logoutResp = await fetchComTimeout(
      `${baseUrl}/instance/logout/${encodeURIComponent(instance)}`,
      { method: 'DELETE', headers: { apikey: apiKey } },
      12000
    ).catch((err) => {
      console.warn('[whatsappEvolutionService] logout antes do reset:', err);
      return null;
    });
    if (logoutResp && !logoutResp.ok && logoutResp.status !== 404) {
      console.warn(`[whatsappEvolutionService] logout retornou HTTP ${logoutResp.status}`);
    }
    const delResp = await fetchComTimeout(
      `${baseUrl}/instance/delete/${encodeURIComponent(instance)}`,
      { method: 'DELETE', headers: { apikey: apiKey } },
      12000
    ).catch((err) => {
      console.warn('[whatsappEvolutionService] delete antes do reset:', err);
      return null;
    });
    if (delResp && !delResp.ok && delResp.status !== 404) {
      console.warn(`[whatsappEvolutionService] delete retornou HTTP ${delResp.status}`);
    }
    await new Promise((r) => setTimeout(r, 2000));
    return await criarOuConectarInstanciaEvolution(cfg, empresaId, onStatus);
  } catch (err) {
    console.warn('[whatsappEvolutionService] Erro ao resetar instância Evolution:', err);
    return { ok: false, msg: 'Erro ao resetar sessão na Evolution API.' };
  }
}

export async function criarOuConectarInstanciaEvolution(
  cfg: EvolutionEmpresaConfig,
  empresaId: string,
  onStatus?: (msg: string) => void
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
    onStatus?.('Acordando servidor Evolution...');
    const acordou = await acordarEvolutionServer(baseUrl, apiKey, onStatus);
    if (!acordou) {
      return {
        ok: false,
        msg: 'Servidor Evolution no Render ainda está iniciando ou inacessível. Aguarde alguns segundos e tente novamente.'
      };
    }

    // 0.1 Se já estiver conectado, retorna imediatamente sem invalidar a sessão
    onStatus?.('Verificando estado da instância...');
    const estadoAtual = await obterEstadoConexaoEvolution(cfg);
    if (estadoAtual === 'open') {
      return { ok: true, conectado: true, msg: `WhatsApp (${instance}) já está conectado!` };
    }

    // 1. Só cria a instância se ela ainda não existir (estado === 'unknown')
    let criouInstancia = false;
    let qrDaCriacao = '';
    if (estadoAtual === 'unknown') {
      onStatus?.(`Criando instância ${instance}...`);
      criouInstancia = true;
      const criado = await criarInstanciaEvolution(baseUrl, instance, apiKey);
      qrDaCriacao = criado.qrDataUrl;
    }

    // 2. Configura webhook apontando para bot-pedidos (formato Evolution API v2)
    await configurarWebhookEvolution(baseUrl, instance, apiKey, webhookUrl);

    if (qrDaCriacao) {
      return {
        ok: true,
        qrcodeBase64: qrDaCriacao,
        msg: 'QR Code gerado! Abra o WhatsApp no celular → Dispositivos Conectados → Ler QR Code.'
      };
    }

    // 3. Solicita QR Code com polling de até 8 tentativas (Baileys costuma retornar count: 0 na 1ª chamada)
    let ultimoMsg = '';
    for (let tentativa = 0; tentativa < 8; tentativa++) {
      onStatus?.(`Solicitando QR Code (tentativa ${tentativa + 1}/8)...`);
      const connResp = await fetchComTimeout(
        `${baseUrl}/instance/connect/${encodeURIComponent(instance)}`,
        { method: 'GET', headers: { apikey: apiKey } },
        20000
      );

      if (connResp.status === 404 && !criouInstancia) {
        onStatus?.(`Instância ausente; criando ${instance}...`);
        criouInstancia = true;
        const criado = await criarInstanciaEvolution(baseUrl, instance, apiKey);
        await configurarWebhookEvolution(baseUrl, instance, apiKey, webhookUrl);
        if (criado.qrDataUrl) {
          return {
            ok: true,
            qrcodeBase64: criado.qrDataUrl,
            msg: 'QR Code gerado! Abra o WhatsApp no celular → Dispositivos Conectados → Ler QR Code.'
          };
        }
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }

      const connJson = (await connResp.json().catch(() => ({}))) as {
        base64?: string;
        code?: string;
        qrcode?: { base64?: string; code?: string };
        instance?: { state?: string };
        message?: string;
      };

      if (connResp.status === 401 || connResp.status === 403) {
        console.warn(`[whatsappEvolutionService] instance/connect HTTP ${connResp.status}`);
        return {
          ok: false,
          msg: `API Key inválida ou sem permissão na Evolution API (HTTP ${connResp.status}).`
        };
      }

      if (!connResp.ok) {
        ultimoMsg = connJson.message || `Evolution API retornou HTTP ${connResp.status}.`;
        console.warn(`[whatsappEvolutionService] instance/connect tentativa ${tentativa + 1}/8:`, ultimoMsg);
      } else {
        if (connJson.instance?.state === 'open') {
          return { ok: true, conectado: true, msg: `WhatsApp (${instance}) já está conectado!` };
        }

        const qrDataUrl = await extrairQrDataUrl(
          connJson.base64 || connJson.qrcode?.base64,
          connJson.code || connJson.qrcode?.code
        );
        if (qrDataUrl) {
          return {
            ok: true,
            qrcodeBase64: qrDataUrl,
            msg: 'QR Code gerado! Abra o WhatsApp no celular → Dispositivos Conectados → Ler QR Code.'
          };
        }
        ultimoMsg = connJson.message || ultimoMsg;
      }

      // Na tentativa 3 (índice 2), reinicia a instância via POST /instance/restart caso a sessão esteja travada
      if (tentativa === 2) {
        onStatus?.('Reiniciando instância Evolution...');
        await reiniciarInstanciaEvolution(baseUrl, instance, apiKey);
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }

      if (tentativa < 7) {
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

export async function enviarMensagemWhatsAppEvolution(
  cfg: EvolutionEmpresaConfig,
  telefoneDestino: string,
  texto: string
): Promise<{ ok: boolean; msg: string }> {
  const baseUrl = cfg.url.trim().replace(/\/+$/, '');
  const instance = cfg.instance.trim();
  const apiKey = cfg.apiKey.trim();
  const numero = normalizarTelefoneWhatsAppBr(telefoneDestino);
  if (!baseUrl || !instance || !apiKey || numero.length < 10) {
    return { ok: false, msg: 'Evolution API ou telefone de destino inválido.' };
  }
  try {
    const resp = await fetchComTimeout(
      `${baseUrl}/message/sendText/${encodeURIComponent(instance)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: apiKey },
        body: JSON.stringify({ number: numero, text: texto })
      },
      18000
    );
    if (!resp.ok) {
      return { ok: false, msg: `Evolution API retornou HTTP ${resp.status}.` };
    }
    return { ok: true, msg: 'Mensagem enviada via WhatsApp (Evolution API)!' };
  } catch (err) {
    console.warn('[whatsappEvolutionService] Falha ao enviar mensagem Evolution:', err);
    return { ok: false, msg: 'Falha de rede ao enviar via Evolution API.' };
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
  } catch (err) {
    console.warn('[whatsappEvolutionService] Erro de rede ao enviar teste WhatsApp:', err);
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
  } catch (err) {
    console.warn('[whatsappEvolutionService] Erro ao configurar webhook do Telegram:', err);
    return { ok: false, msg: 'Erro de rede ao configurar webhook do Telegram.' };
  }
}

export interface ContatoWhatsAppEvolution {
  id: string;
  nome: string;
  numero: string;
  origem: 'EVOLUTION' | 'AGENDA' | 'VCARD' | 'MANUAL';
}

export function normalizarTelefoneWhatsAppBr(valor: string): string {
  const digits = String(valor || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length >= 10 && digits.length <= 11) return `55${digits}`;
  return digits;
}

export function gerarLinkWhatsAppComMensagem(numero: string, mensagem: string): string {
  const fone = normalizarTelefoneWhatsAppBr(numero);
  const texto = encodeURIComponent(String(mensagem || '').trim());
  if (!fone) return '';
  return `https://wa.me/${fone}${texto ? `?text=${texto}` : ''}`;
}

function extrairArrayEvolution(json: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(json)) return json as Array<Record<string, unknown>>;
  if (json && typeof json === 'object') {
    const obj = json as Record<string, unknown>;
    if (Array.isArray(obj.contacts)) return obj.contacts as Array<Record<string, unknown>>;
    if (Array.isArray(obj.data)) return obj.data as Array<Record<string, unknown>>;
    if (Array.isArray(obj.records)) return obj.records as Array<Record<string, unknown>>;
  }
  return [];
}

async function descobrirInstanciaAbertaEvolution(
  baseUrl: string,
  apiKey: string,
  preferida: string
): Promise<{ instancia: string; conectada: boolean }> {
  try {
    const resp = await fetchComTimeout(
      `${baseUrl}/instance/fetchInstances`,
      { method: 'GET', headers: { apikey: apiKey } },
      12000
    );
    if (!resp.ok) return { instancia: preferida, conectada: true };
    const lista = extrairArrayEvolution(await resp.json().catch(() => []));
    const normalizadas = lista
      .map((item) => {
        const instObj = (item.instance && typeof item.instance === 'object'
          ? (item.instance as Record<string, unknown>)
          : item) as Record<string, unknown>;
        const nome = String(instObj.instanceName || instObj.name || '').trim();
        const state = String(
          instObj.connectionStatus || instObj.state || instObj.status || ''
        ).toLowerCase();
        return { nome, aberta: state === 'open' || state === 'connected' };
      })
      .filter((x) => x.nome);

    const prefObj = normalizadas.find((x) => x.nome === preferida && x.aberta);
    if (prefObj) return { instancia: prefObj.nome, conectada: true };
    const qualquerAberta = normalizadas.find((x) => x.aberta);
    if (qualquerAberta) return { instancia: qualquerAberta.nome, conectada: true };
    if (normalizadas.length > 0) return { instancia: preferida, conectada: false };
    return { instancia: preferida, conectada: true };
  } catch (err) {
    console.warn('[whatsappEvolutionService] falha ao descobrir instância aberta:', err);
    return { instancia: preferida, conectada: true };
  }
}

export async function listarContatosWhatsAppEvolution(
  cfg: EvolutionEmpresaConfig
): Promise<{ ok: boolean; contatos: ContatoWhatsAppEvolution[]; msg: string }> {
  const baseUrl = cfg.url.trim().replace(/\/+$/, '');
  const instance = cfg.instance.trim();
  const apiKey = cfg.apiKey.trim();
  if (!baseUrl || !instance || !apiKey) {
    return {
      ok: false,
      contatos: [],
      msg: 'Configure URL, Instância e API Key da Evolution API para puxar contatos do WhatsApp.'
    };
  }

  try {
    await acordarEvolutionServer(baseUrl);
    const descoberta = await descobrirInstanciaAbertaEvolution(baseUrl, apiKey, instance);
    if (!descoberta.conectada) {
      return {
        ok: false,
        contatos: [],
        msg: 'Nenhuma instância WhatsApp conectada na Evolution API. Leia o QR Code em Configurações ou use "Importar .vcf".'
      };
    }
    const instAlvo = descoberta.instancia;

    const buscarEndpoint = async (endpoint: string): Promise<Array<Record<string, unknown>>> => {
      const resp = await fetchComTimeout(
        `${baseUrl}${endpoint}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: apiKey },
          body: JSON.stringify({ where: {} })
        },
        18000
      );
      if (!resp.ok) return [];
      const json = await resp.json().catch(() => []);
      return extrairArrayEvolution(json);
    };

    let raw = await buscarEndpoint(`/chat/findContacts/${encodeURIComponent(instAlvo)}`);
    if (raw.length === 0) {
      raw = await buscarEndpoint(`/chat/findChats/${encodeURIComponent(instAlvo)}`);
    }

    const vistos = new Set<string>();
    const contatos: ContatoWhatsAppEvolution[] = [];
    for (const item of raw) {
      const jid = String(item.remoteJid || item.id || '').trim();
      if (!jid || jid.endsWith('@g.us') || jid.includes('status@broadcast') || jid.includes('@lid')) continue;
      const numero = normalizarTelefoneWhatsAppBr(jid.split('@')[0] || '');
      if (numero.length < 10 || vistos.has(numero)) continue;
      vistos.add(numero);
      const nome = String(item.name || item.pushName || '').trim() || `+${numero}`;
      contatos.push({
        id: jid,
        nome,
        numero,
        origem: 'EVOLUTION'
      });
    }

    contatos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return {
      ok: true,
      contatos,
      msg:
        contatos.length > 0
          ? `${contatos.length} contato(s) carregado(s) do WhatsApp (${instAlvo}).`
          : `Instância "${instAlvo}" conectada, mas nenhum contato retornado pela Evolution API.`
    };
  } catch (err) {
    console.warn('[whatsappEvolutionService] Falha ao listar contatos Evolution:', err);
    return { ok: false, contatos: [], msg: 'Erro de rede ao consultar contatos na Evolution API.' };
  }
}
