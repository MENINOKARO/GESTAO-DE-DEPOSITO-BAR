import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, apikey'
};

interface CartItemBot {
  produto_id: string;
  produto_nome: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

interface BotSessionState {
  etapa:
    | 'ITENS'
    | 'CONFIRMAR_QTD_ESTOQUE'
    | 'NOME'
    | 'CONFIRMAR_CADASTRO'
    | 'ENDERECO'
    | 'PAGAMENTO'
    | 'TROCO'
    | 'OBS'
    | 'CONFIRMAR'
    | 'COMPROVANTE_PIX';
  itens: CartItemBot[];
  ajusteEstoquePendente?: {
    produto_id: string;
    produto_nome: string;
    preco_unitario: number;
    quantidade_disponivel: number;
  };
  clienteId?: string;
  cliente?: string;
  telefone?: string;
  endereco?: string;
  localizacaoLink?: string;
  forma_pagamento?: string;
  observacoes?: string;
  atendimentoHumano?: boolean;
  aguardandoComprovanteDeliveryId?: string;
  aguardandoComprovantePedidoNum?: string;
  lastMsgId?: string;
  updatedAt: number;
}

function moeda(v: number): string {
  return `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
}

function extrairTextoTelegram(body: Record<string, unknown>): {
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

function extrairTextoEvolution(body: Record<string, unknown>): {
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

function formatarTelegramHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*([^*]+)\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

async function enviarRespostaTelegram(token: string, chatId: string, texto: string): Promise<void> {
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

async function enviarRespostaEvolution(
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

async function enviarLogoTelegram(token: string, chatId: string, logoUrl: string, caption: string): Promise<boolean> {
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

async function enviarLogoEvolution(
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ ok: false, msg: 'Secrets do Supabase ausentes.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const urlObj = new URL(req.url);
    const canal = String(urlObj.searchParams.get('canal') || 'evolution').toLowerCase();
    const empresaId = String(urlObj.searchParams.get('empresa_id') || '').trim();
    if (!empresaId) {
      return new Response(JSON.stringify({ ok: false, msg: 'empresa_id obrigatório na URL do webhook.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const entrada = canal === 'telegram' ? extrairTextoTelegram(body) : extrairTextoEvolution(body);
    if (!entrada || !entrada.texto) {
      return new Response(JSON.stringify({ ok: true, ignored: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const [{ data: empresa }, { data: produtos }, { data: cfgRows }, { data: usuariosRows }] = await Promise.all([
      admin.from('empresas').select('*').eq('id', empresaId).maybeSingle(),
      admin.from('produtos').select('id,nome,preco_venda,estoque_atual').eq('empresa_id', empresaId).order('nome'),
      admin
        .from('config')
        .select('chave,valor')
        .in('chave', [
          `BOT_STATE_${empresaId}_${entrada.chatId}`,
          `EVO_CFG_${empresaId}`,
          `PRODUTOS_VALIDADE_${empresaId.toUpperCase()}`,
          `USUARIOS_CONTATOS_${empresaId.toUpperCase()}`,
          `EMPRESA_LOGO_${empresaId.toUpperCase()}`,
          `TAXA_DELIVERY_PADRAO_${empresaId.toUpperCase()}`,
          `DELIVERY_PIX_COMPROVANTES_${empresaId.toUpperCase()}`,
          `AVALIACOES_ATENDIMENTO_${empresaId.toUpperCase()}`,
          'LOGO_EMPRESA',
          'TAXA_DELIVERY_PADRAO',
          'SAAS_MASTER_CONFIG',
          'WEBAPP_URL'
        ]),
      admin
        .from('usuarios')
        .select('id,username,nome,perfil,ativo,telegram_chat_id')
        .eq('empresa_id', empresaId)
        .eq('ativo', true)
    ]);

    if (!empresa || String(empresa.status_assinatura || '').toUpperCase() === 'BLOQUEADO') {
      return new Response(JSON.stringify({ ok: false, msg: 'Empresa inativa ou bloqueada.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const cfgMap = new Map<string, string>();
    for (const r of (cfgRows || []) as Array<{ chave: string; valor: string }>) {
      cfgMap.set(r.chave, r.valor);
    }

    const logoEmpresa =
      cfgMap.get(`EMPRESA_LOGO_${empresaId.toUpperCase()}`) ||
      cfgMap.get('LOGO_EMPRESA') ||
      '';
    const taxaDeliveryPadrao = Math.max(
      0,
      Number(
        cfgMap.get(`TAXA_DELIVERY_PADRAO_${empresaId.toUpperCase()}`) ??
          cfgMap.get('TAXA_DELIVERY_PADRAO') ??
          0
      ) || 0
    );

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

    const stateKey = `BOT_STATE_${empresaId}_${entrada.chatId}`;
    const msgLockKey = `BOT_MSG_${empresaId}_${entrada.msgId}`;
    const rawState = cfgMap.get(stateKey);
    let state: BotSessionState | null = null;
    if (rawState) {
      try {
        const parsed = JSON.parse(rawState) as BotSessionState;
        if (Date.now() - parsed.updatedAt < 30 * 60 * 1000) state = parsed;
      } catch {
        state = null;
      }
    }

    // Evita processar 2x a mesma mensagem (reenvio de webhook ou clique duplo)
    if (entrada.msgId && entrada.msgId !== 'EVO_' && entrada.msgId !== 'TG_') {
      if (state?.lastMsgId === entrada.msgId) {
        return new Response(JSON.stringify({ ok: true, deduplicated: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const { data: msgJaFoi } = await admin
        .from('config')
        .select('chave')
        .eq('chave', msgLockKey)
        .maybeSingle();
      if (msgJaFoi) {
        return new Response(JSON.stringify({ ok: true, deduplicated: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      await admin.from('config').upsert(
        { chave: msgLockKey, valor: String(Date.now()), updated_at: new Date().toISOString() },
        { onConflict: 'chave' }
      );
    }

    const validadesMap = (() => {
      try {
        const raw = cfgMap.get(`PRODUTOS_VALIDADE_${empresaId.toUpperCase()}`);
        return raw ? (JSON.parse(raw) as Record<string, string>) : {};
      } catch {
        return {};
      }
    })();

    const contatosUsrMap = (() => {
      try {
        const raw = cfgMap.get(`USUARIOS_CONTATOS_${empresaId.toUpperCase()}`);
        return raw ? (JSON.parse(raw) as Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>) : {};
      } catch {
        return {};
      }
    })();

    const catalogo = ((produtos || []) as Array<{
      id: string;
      nome: string;
      preco_venda: number;
      estoque_atual: number;
    }>)
      .filter((p) => Number(p.preco_venda) > 0 && Number(p.estoque_atual) > 0)
      .map((p) => ({ ...p, data_validade: validadesMap[p.id] || '' }));

    const texto = entrada.texto;
    const upper = texto.toUpperCase();

    if (canal === 'telegram' && entrada.chatId) {
      await admin.from('config').upsert(
        {
          chave: `TG_ULTIMO_CHAT_${empresaId}`,
          valor: JSON.stringify({ chatId: entrada.chatId, nome: entrada.nome, updatedAt: Date.now() }),
          updated_at: new Date().toISOString()
        },
        { onConflict: 'chave' }
      );
    }

    const telefonesBrEquivalentes = (aRaw: string, bRaw: string): boolean => {
      let a = String(aRaw || '').replace(/\D/g, '');
      let b = String(bRaw || '').replace(/\D/g, '');
      if (!a || !b || a.length < 8 || b.length < 8) return false;
      if (a.startsWith('55') && a.length > 11) a = a.slice(2);
      if (b.startsWith('55') && b.length > 11) b = b.slice(2);
      if (a === b || a.endsWith(b) || b.endsWith(a)) return true;
      // Trata diferença do 9º dígito brasileiro (mesmo DDD + últimos 8 dígitos)
      if (a.length >= 10 && b.length >= 10) {
        return a.slice(0, 2) === b.slice(0, 2) && a.slice(-8) === b.slice(-8);
      }
      return a.slice(-8) === b.slice(-8);
    };

    // Reconhecimento de Usuário do Sistema (por Telegram ID ou WhatsApp ID)
    const numRemetente = entrada.telefone.replace(/\D/g, '');
    const listaUsuarios = (usuariosRows || []) as Array<{
      id: string;
      username: string;
      nome: string;
      perfil: string;
      telegram_chat_id?: string;
    }>;
    let usuarioSistema = listaUsuarios.find((u) => {
      const extra = contatosUsrMap[u.id] || {};
      const tg = String(u.telegram_chat_id || extra.telegram_chat_id || '').trim();
      const zap = String(extra.whatsapp_id || '').replace(/\D/g, '').trim();
      if (canal === 'telegram') {
        return Boolean(tg && tg === entrada.chatId);
      }
      return telefonesBrEquivalentes(numRemetente, zap);
    });
    if (!usuarioSistema && canal === 'telegram' && String(empresa.telegram_chat_id || '').trim() === entrada.chatId) {
      usuarioSistema =
        listaUsuarios.find((u) => String(u.perfil || '').toUpperCase() === 'DONO') ||
        listaUsuarios[0];
    }
    if (!usuarioSistema && canal !== 'telegram' && telefonesBrEquivalentes(numRemetente, String(empresa.telefone || ''))) {
      usuarioSistema =
        listaUsuarios.find((u) => String(u.perfil || '').toUpperCase() === 'DONO') ||
        listaUsuarios[0];
    }

    const salvarEstado = async (st: BotSessionState | null) => {
      if (!st) {
        await admin.from('config').delete().eq('chave', stateKey);
      } else {
        st.updatedAt = Date.now();
        st.lastMsgId = entrada.msgId;
        await admin.from('config').upsert(
          { chave: stateKey, valor: JSON.stringify(st), updated_at: new Date().toISOString() },
          { onConflict: 'chave' }
        );
      }
    };

    const montarCardapio = () => {
      if (catalogo.length === 0) return 'Nenhum produto cadastrado no momento.';
      const promosValidade = catalogo.filter((p) => {
        if (!p.data_validade) return false;
        const ms = new Date(`${p.data_validade}T12:00:00`).getTime();
        if (Number.isNaN(ms)) return false;
        return Math.ceil((ms - Date.now()) / 86400000) <= 15;
      });
      const promoSec =
        promosValidade.length > 0
          ? `🔥 *Promoções & Combos do Dia (Oferta Especial):*\n` +
            promosValidade
              .slice(0, 4)
              .map((p) => {
                const idxReal = catalogo.findIndex((c) => c.id === p.id) + 1;
                return `➡️ *${idxReal}.* ${p.nome} — ${moeda(p.preco_venda)} *(Leve 2+ e aproveite!)*`;
              })
              .join('\n') +
            `\n\n`
          : '';

      const lista = catalogo
        .slice(0, 25)
        .map((p, idx) => `➡️ *${idx + 1}.* ${p.nome} — ${moeda(p.preco_venda)}`)
        .join('\n');
      const taxaLinha =
        taxaDeliveryPadrao > 0
          ? `🛵 *Taxa de Entrega:* ${moeda(taxaDeliveryPadrao)}\n\n`
          : '';
      return (
        `${promoSec}🛒 *Cardápio — ${empresa.nome}*\n${taxaLinha}${lista}\n\n` +
        `Digite o *número* ou *nome* do produto (ex.: \`1\`, \`1x2\` ou \`2 heineken\`).\n` +
        `Comandos: *CARRINHO* | *REMOVER 1* | *LIMPAR* | *FINALIZAR* | *ATENDENTE*`
      );
    };

    const formatarItensComSetas = (itens: CartItemBot[]) =>
      itens
        .map((i, idx) => `➡️ *${idx + 1}.* ${i.quantidade}x ${i.produto_nome} — ${moeda(i.subtotal)}`)
        .join('\n');

    const montarResumoPedidoTexto = (st: BotSessionState, linhaPgto: string) => {
      const subtotal = st.itens.reduce((acc, i) => acc + i.subtotal, 0);
      const total = subtotal + taxaDeliveryPadrao;
      return (
        `📋 *Resumo do Pedido*\n\n` +
        `👤 *Cliente:* ${st.cliente || entrada.nome}\n` +
        `📞 *Telefone:* ${st.telefone || 'Não informado'}\n` +
        `📍 *Endereço:* ${st.endereco || '-'}\n` +
        (st.localizacaoLink ? `🗺️ *Localização:* ${st.localizacaoLink}\n` : '') +
        `💳 *Pagamento:* ${linhaPgto}\n\n` +
        `🛍️ *Itens:*\n${formatarItensComSetas(st.itens)}\n\n` +
        `Subtotal: *${moeda(subtotal)}*\n` +
        `Taxa Entrega: *${moeda(taxaDeliveryPadrao)}*\n` +
        `💰 *Total: ${moeda(total)}*\n\n` +
        `Digite:\n` +
        `➡️ *1* para *CONFIRMAR*\n` +
        `➡️ *2* para *ALTERAR* itens/dados\n` +
        `➡️ *3* para *CANCELAR*`
      );
    };

    const montarExtratoPadraoCupom = (params: {
      pedidoNum: string;
      cliente: string;
      telefone: string;
      endereco: string;
      itens: CartItemBot[];
      subtotal: number;
      taxaEntrega: number;
      total: number;
      formaPagamento: string;
    }) => {
      const agoraFmt = new Date().toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      const sep = '------------------------------------------';
      const cab = [
        `*${empresa.nome}*`,
        empresa.telefone ? `Tel: ${empresa.telefone}` : '',
        empresa.cidade ? `End: ${empresa.cidade}` : '',
        empresa.cnpj ? `CNPJ: ${empresa.cnpj}` : ''
      ]
        .filter(Boolean)
        .join('\n');
      const itensLinhas = params.itens
        .map((it) => `${it.quantidade}x ${it.produto_nome} - ${moeda(it.subtotal)}`)
        .join('\n');
      return [
        cab,
        sep,
        `*PEDIDO DELIVERY #${params.pedidoNum}*`,
        agoraFmt,
        sep,
        `Cliente: ${params.cliente}`,
        params.telefone ? `Tel: ${params.telefone}` : '',
        params.endereco ? `End: ${params.endereco}` : '',
        sep,
        itensLinhas,
        sep,
        `Subtotal: ${moeda(params.subtotal)}`,
        `Taxa Entrega: ${moeda(params.taxaEntrega)}`,
        `*TOTAL: ${moeda(params.total)}*`,
        `Pagamento: ${params.formaPagamento}`,
        sep,
        'Sistema desenvolvido por MeninoKaro Tecnologia'
      ]
        .filter(Boolean)
        .join('\n');
    };

    const buscarClienteCadastrado = async () => {
      const { data: cliRows } = await admin
        .from('clientes')
        .select('id,nome,telefone,endereco,observacoes')
        .eq('empresa_id', empresaId);
      const lista = (cliRows || []) as Array<{
        id: string;
        nome?: string;
        telefone?: string;
        endereco?: string;
        observacoes?: string;
      }>;
      if (canal === 'telegram') {
        const porTg = lista.find((c) => String(c.observacoes || '').includes(`[TG:${entrada.chatId}]`));
        if (porTg) return porTg;
      }
      if (numRemetente.length >= 8) {
        const porTel = lista.find((c) => telefonesBrEquivalentes(numRemetente, String(c.telefone || '')));
        if (porTel) return porTel;
      }
      return undefined;
    };

    const salvarOuAtualizarClienteProgressivo = async (dados: {
      clienteId?: string;
      nome?: string;
      telefone?: string;
      endereco?: string;
    }): Promise<string | undefined> => {
      const nomeLimpo = String(dados.nome || '').trim();
      if (!nomeLimpo) return dados.clienteId;
      let idAtual = dados.clienteId;
      if (!idAtual) {
        const existente = await buscarClienteCadastrado();
        if (existente?.id) idAtual = existente.id;
      }
      const tagOrigem = canal === 'telegram' ? `Cadastro automático (BOT TG) [TG:${entrada.chatId}]` : 'Cadastro automático (BOT ZAP)';
      if (idAtual) {
        await admin
          .from('clientes')
          .update({
            nome: nomeLimpo,
            ...(dados.telefone ? { telefone: dados.telefone } : {}),
            ...(dados.endereco ? { endereco: dados.endereco } : {}),
            observacoes: tagOrigem
          })
          .eq('id', idAtual)
          .eq('empresa_id', empresaId);
        return idAtual;
      }
      const { data: todosCli } = await admin.from('clientes').select('id').eq('empresa_id', empresaId);
      let maxCli = 0;
      for (const r of (todosCli || []) as Array<{ id?: string }>) {
        const m = String(r.id || '').trim().match(/^CLI-0*(\d+)$/i);
        if (m) maxCli = Math.max(maxCli, parseInt(m[1], 10));
      }
      const novoCliId = `CLI-${String(maxCli + 1).padStart(4, '0')}`;
      await admin.from('clientes').insert({
        id: novoCliId,
        empresa_id: empresaId,
        nome: nomeLimpo,
        telefone: dados.telefone || '',
        endereco: dados.endereco || '',
        limite_fiado: 0,
        observacoes: tagOrigem
      });
      return novoCliId;
    };

    if (upper === 'CANCELAR' || upper === 'SAIR' || texto === '/cancelar') {
      await salvarEstado(null);
      await responder('❌ Atendimento cancelado. Quando quiser pedir, basta mandar um Oi!');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Menu Operacional do Sistema quando o remetente é Usuário cadastrado (não abre cardápio automático)
    const ehComandoCardapio = texto === '/cardapio' || upper === 'CARDAPIO' || upper === 'CARDÁPIO';
    if (usuarioSistema && !ehComandoCardapio) {
      if (state) void salvarEstado(null);
      const perfilUsr = String(usuarioSistema.perfil || 'VENDEDOR').toUpperCase();
      const ehDono = perfilUsr === 'DONO' || perfilUsr === 'ADMIN';
      const ehGerente = perfilUsr === 'GERENTE' || perfilUsr === 'GERENCIAL';
      const hojeYmd = new Date().toISOString().slice(0, 10);

      if ((texto === '/vendas' || texto === '/caixa' || texto === '/resumo') && (ehDono || ehGerente)) {
        const [{ data: vendasHoje }, { data: fluxoHoje }] = await Promise.all([
          admin.from('vendas').select('total').eq('empresa_id', empresaId).gte('data_hora', `${hojeYmd}T00:00:00`),
          admin.from('fluxo_caixa').select('tipo,valor').eq('empresa_id', empresaId).gte('data_hora', `${hojeYmd}T00:00:00`)
        ]);
        const totalVendas = (vendasHoje || []).reduce((acc, v: { total?: number }) => acc + (Number(v.total) || 0), 0);
        const entradas = (fluxoHoje || [])
          .filter((f: { tipo?: string }) => String(f.tipo || '').toUpperCase() === 'ENTRADA')
          .reduce((acc, f: { valor?: number }) => acc + (Number(f.valor) || 0), 0);
        const saidas = (fluxoHoje || [])
          .filter((f: { tipo?: string }) => String(f.tipo || '').toUpperCase() === 'SAIDA')
          .reduce((acc, f: { valor?: number }) => acc + (Number(f.valor) || 0), 0);
        await responder(
          `💰 *Resumo Financeiro Hoje — ${empresa.nome}*\n` +
            `👤 ${usuarioSistema.nome} (${perfilUsr})\n\n` +
            `• Vendas Hoje (${(vendasHoje || []).length}): *${fmtMoeda(totalVendas)}*\n` +
            `• Entradas Caixa: *${fmtMoeda(entradas)}*\n` +
            `• Saídas Caixa: *${fmtMoeda(saidas)}*\n` +
            `• Saldo do Dia: *${fmtMoeda(entradas - saidas)}*`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (texto === '/estoque') {
        const baixos = catalogo.filter((p) => Number(p.estoque_atual) <= 5).slice(0, 15);
        const linhas = baixos.length
          ? baixos.map((p) => `• ${p.nome}: *${p.estoque_atual} un*`).join('\n')
          : '✅ Nenhum produto com estoque crítico (<= 5 un).';
        await responder(`📦 *Estoque Crítico — ${empresa.nome}*\n\n${linhas}`);
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const [{ data: cmdsAbertas }, { data: delivPend }] = await Promise.all([
        admin.from('comandas').select('id,cliente,total').eq('empresa_id', empresaId).eq('status', 'ABERTA'),
        admin.from('delivery').select('id,cliente,status,total').eq('empresa_id', empresaId).in('status', ['PENDENTE', 'PREPARANDO', 'EM_ROTA'])
      ]);

      if (texto === '/comandas') {
        const lista = (cmdsAbertas || []).slice(0, 15).map((c: { cliente?: string; total?: number }) =>
          `• ${c.cliente || 'Balcão'} — *${fmtMoeda(Number(c.total) || 0)}*`
        );
        await responder(
          `🍺 *Comandas Abertas (${(cmdsAbertas || []).length}) — ${empresa.nome}*\n\n` +
            (lista.length ? lista.join('\n') : 'Nenhuma comanda aberta no momento.')
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (texto === '/delivery') {
        const lista = (delivPend || []).slice(0, 15).map((d: { cliente?: string; status?: string; total?: number }) =>
          `• ${d.cliente || 'Cliente'} [${d.status}] — *${fmtMoeda(Number(d.total) || 0)}*`
        );
        await responder(
          `🛵 *Deliveries Ativos (${(delivPend || []).length}) — ${empresa.nome}*\n\n` +
            (lista.length ? lista.join('\n') : 'Nenhum delivery pendente no momento.')
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const criticos = catalogo.filter((p) => Number(p.estoque_atual) <= 5).length;
      const proxVal = catalogo.filter((p) => {
        if (!p.data_validade) return false;
        const ms = new Date(`${p.data_validade}T12:00:00`).getTime();
        return !Number.isNaN(ms) && Math.ceil((ms - Date.now()) / 86400000) <= 15;
      }).length;

      const comandosPerfil = ehDono
        ? '*/vendas* • */caixa* • */comandas* • */delivery* • */estoque*'
        : ehGerente
        ? '*/vendas* • */comandas* • */delivery* • */estoque*'
        : '*/comandas* • */delivery* • */estoque*';

      await responder(
        `${ehDono ? '👑' : ehGerente ? '🛡️' : '🧑‍💼'} *Painel da Empresa — ${empresa.nome}*\n` +
          `👤 *Usuário:* ${usuarioSistema.nome} (*${perfilUsr}*)\n\n` +
          `➡️ 🍺 *Comandas Abertas:* ${(cmdsAbertas || []).length}\n` +
          `➡️ 🛵 *Deliveries Ativos:* ${(delivPend || []).length}\n` +
          `➡️ 🚨 *Produtos Estoque Baixo:* ${criticos}\n` +
          (proxVal > 0 ? `➡️ ⏳ *Validade Próxima (<=15d):* ${proxVal}\n` : '') +
          `\n📌 *Comandos do seu perfil:* ${comandosPerfil}\n` +
          `_Para testar o fluxo de cliente, digite /cardapio._`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Transbordo Humano: Atendente digitou "finalizar contato" pelo WhatsApp (fromMe)
    if (entrada.fromMe && texto.toLowerCase().includes('finalizar contato')) {
      await salvarEstado(null);
      await responder(
        `✅ *Atendimento finalizado!* Quando precisar fazer um novo pedido, basta mandar um *OI*.\n\n` +
          `⭐ De *1 a 5*, qual nota você dá para nosso atendimento? (Ex.: *5 Gostei muito do serviço*)`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Se o atendimento humano estiver ativo, o robô fica em silêncio até "finalizar contato"
    if (state?.atendimentoHumano && !usuarioSistema) {
      if (texto.toLowerCase().includes('finalizar contato')) {
        await salvarEstado(null);
        await responder(
          `✅ *Atendimento finalizado!* Quando precisar fazer um novo pedido, digite *OI*.\n\n` +
            `⭐ De *1 a 5*, qual nota você dá para nosso atendimento?`
        );
      }
      return new Response(JSON.stringify({ ok: true, human_handoff: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Cliente solicitando atendente humano em qualquer etapa da conversa
    if (
      !usuarioSistema &&
      /(falar com atendente|chamar atendente|atendimento humano|\batendente\b|\bhumano\b|\bsuporte\b)/i.test(texto)
    ) {
      const novoHumano: BotSessionState = {
        ...(state || { etapa: 'ITENS', itens: [], telefone: entrada.telefone }),
        atendimentoHumano: true,
        updatedAt: Date.now()
      };
      await salvarEstado(novoHumano);
      await responder(
        `👨‍💼 *Transferindo para um atendente humano...*\n` +
          `Aguarde um momento que nossa equipe já vai responder por aqui!\n` +
          `_(O robô ficará pausado até o atendente digitar *finalizar contato*.)_`
      );
      if (empresa.telegram_bot_token && empresa.telegram_chat_id) {
        void enviarRespostaTelegram(
          String(empresa.telegram_bot_token),
          String(empresa.telegram_chat_id),
          `🔔 *Cliente solicitou Atendente Humano (${canal.toUpperCase()})*\nCliente: *${entrada.nome}* (${entrada.telefone || entrada.chatId})\nMsg: ${texto}`
        );
      }
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Avaliação rápida pós-entrega (1 a 5 com comentário opcional, sem sessão ativa) -> registra por cliente
    const matchAv = !state ? texto.match(/^([1-5])(?:\s*[-–:]?\s*(.+))?$/s) : null;
    if (matchAv) {
      const notaNum = Number(matchAv[1]);
      const comentarioAv = (matchAv[2] || '').trim();
      const cliAv = await buscarClienteCadastrado();
      const chaveAv = `AVALIACOES_ATENDIMENTO_${empresaId.toUpperCase()}`;
      const rawAv = cfgMap.get(chaveAv);
      let listaAv: Array<Record<string, unknown>> = [];
      try {
        if (rawAv) listaAv = JSON.parse(rawAv) as Array<Record<string, unknown>>;
      } catch {
        listaAv = [];
      }
      if (!Array.isArray(listaAv)) listaAv = [];
      listaAv.push({
        id: `AV-${Date.now().toString(36).toUpperCase()}`,
        cliente_id: cliAv?.id || '',
        cliente_nome: cliAv?.nome || entrada.nome || 'Cliente',
        telefone: cliAv?.telefone || entrada.telefone || '',
        nota: notaNum,
        comentario: comentarioAv || undefined,
        canal: canal.toUpperCase(),
        data_hora: new Date().toISOString()
      });
      await admin.from('config').upsert(
        { chave: chaveAv, valor: JSON.stringify(listaAv.slice(-500)), updated_at: new Date().toISOString() },
        { onConflict: 'chave' }
      );
      await responder(
        `⭐ Muito obrigado pela sua nota *${notaNum}/5*` +
          (comentarioAv ? ` e pelo seu comentário ("_${comentarioAv}_")` : '') +
          `! Sua opinião ajuda a melhorar ainda mais nosso atendimento.`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (!state || texto === '/start' || upper === 'OI' || upper === 'OLÁ' || upper === 'OLA' || upper === 'MENU' || ehComandoCardapio) {
      const cliPre = await buscarClienteCadastrado();
      const novoEstado: BotSessionState = {
        etapa: 'ITENS',
        itens: [],
        clienteId: cliPre?.id,
        cliente: cliPre?.nome,
        telefone: cliPre?.telefone || entrada.telefone,
        endereco: cliPre?.endereco,
        updatedAt: Date.now()
      };
      await salvarEstado(novoEstado);
      await responderLogo();
      await responder(`Olá, ${cliPre?.nome || entrada.nome}! Bem-vindo(a) ao atendimento automático.\n\n${montarCardapio()}`);
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'ITENS') {
      if (upper === 'CARRINHO' || upper === 'VER CARRINHO') {
        if (state.itens.length === 0) {
          await responder('🛍️ Seu carrinho está vazio.\n\n' + montarCardapio());
        } else {
          const total = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
          await responder(
            `🛍️ *Seu Carrinho Atual:*\n\n${formatarItensComSetas(state.itens)}\n\n` +
              `💰 *Subtotal: ${moeda(total)}*\n\n` +
              `Digite *REMOVER <nº>* para tirar um item, *LIMPAR*, mais itens ou *FINALIZAR*.`
          );
        }
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (upper === 'LIMPAR') {
        state.itens = [];
        await salvarEstado(state);
        await responder('🗑️ Carrinho esvaziado!\n\n' + montarCardapio());
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const remMatch = upper.match(/^REMOVER\s+(\d+)$/);
      if (remMatch) {
        const remIdx = Number(remMatch[1]) - 1;
        if (remIdx < 0 || remIdx >= state.itens.length) {
          await responder('Item não encontrado no carrinho. Digite *CARRINHO* para conferir a numeração.');
        } else {
          const [removido] = state.itens.splice(remIdx, 1);
          await salvarEstado(state);
          const total = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
          await responder(
            `🗑️ Removido: *${removido.produto_nome}*\n` +
              `Subtotal atual: *${moeda(total)}*\n\n` +
              `Digite mais itens, *CARRINHO* ou *FINALIZAR*.`
          );
        }
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (upper === 'FINALIZAR' || upper === 'PRONTO' || upper === 'CONCLUIR') {
        if (state.itens.length === 0) {
          await responder('Seu carrinho ainda está vazio. Escolha pelo menos 1 item:\n\n' + montarCardapio());
          return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
        if (state.cliente && state.endereco) {
          state.etapa = 'CONFIRMAR_CADASTRO';
          await salvarEstado(state);
          await responder(
            `👋 *Encontrei seu cadastro no sistema!*\n\n` +
              `👤 *Nome:* ${state.cliente}\n` +
              `📞 *Telefone:* ${state.telefone || 'Não informado'}\n` +
              `📍 *Endereço:* ${state.endereco}\n\n` +
              `Deseja usar estes dados cadastrados?\n` +
              `➡️ *1* - Sim, usar estes dados\n` +
              `➡️ *2* - Atualizar nome/endereço`
          );
          return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
        state.etapa = 'NOME';
        await salvarEstado(state);
        await responder(`Perfeito! Qual é o *seu nome completo* para o pedido? (Ou digite *1* para usar "${entrada.nome}")`);
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const partes = texto
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const adicionados: string[] = [];
      for (const parte of partes) {
        const norm = parte.replace(/\s+/g, '');
        const matchNum = norm.match(/^(\d+)(?:[xX*](\d+))?$/);
        let prod: (typeof catalogo)[number] | undefined;
        let qtd = 1;

        if (matchNum) {
          const idx = Number(matchNum[1]) - 1;
          qtd = Math.max(1, Number(matchNum[2] || 1));
          prod = catalogo[idx];
          if (!prod) {
            await responder(`Produto nº ${matchNum[1]} não encontrado no cardápio. Confira os números acima.`);
            return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }
        } else {
          // Entendimento de texto livre (ex.: "quero 2 heineken")
          const textoLimpo = parte
            .replace(/\b(quero|me ve|manda|adiciona|coloca|por favor|de|uma|um)\b/gi, ' ')
            .trim();
          const qtdMatch = textoLimpo.match(/^(\d+)\s*[xX*]?\s+(.+)$/);
          const termo = (qtdMatch ? qtdMatch[2] : textoLimpo).trim().toLowerCase();
          qtd = qtdMatch ? Math.max(1, Number(qtdMatch[1])) : 1;
          prod = catalogo.find((p) => p.nome.toLowerCase().includes(termo));
          if (!prod) {
            await responder('Não encontrei esse item. Digite o número do cardápio (ex.: `1` ou `1x2`) ou *FINALIZAR*.');
            return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }
        }

        const existente = state.itens.find((i) => i.produto_id === prod!.id);
        const jaNoCarrinho = existente ? existente.quantidade : 0;
        const estoqueReal = Math.max(0, Math.floor(Number(prod.estoque_atual) || 0));
        const restanteDisponivel = Math.max(0, estoqueReal - jaNoCarrinho);

        if (qtd > restanteDisponivel) {
          if (restanteDisponivel <= 0) {
            await responder(
              `⚠️ Você já adicionou todo o estoque disponível de *${prod.nome}* (*${estoqueReal} un*).\n\nDigite outro item ou *FINALIZAR*.`
            );
            return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }
          state.etapa = 'CONFIRMAR_QTD_ESTOQUE';
          state.ajusteEstoquePendente = {
            produto_id: prod.id,
            produto_nome: prod.nome,
            preco_unitario: Number(prod.preco_venda),
            quantidade_disponivel: restanteDisponivel
          };
          await salvarEstado(state);
          await responder(
            `⚠️ Temos apenas *${estoqueReal} unidade(s)* de *${prod.nome}* em estoque` +
              (jaNoCarrinho > 0 ? ` (você já tem ${jaNoCarrinho} no carrinho, restam *${restanteDisponivel}*).` : `.`) +
              `\n\nDeseja adicionar *${restanteDisponivel}x ${prod.nome}*?\nResponda *SIM* ou *NÃO*.`
          );
          return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }

        if (existente) {
          existente.quantidade += qtd;
          existente.subtotal = existente.quantidade * existente.preco_unitario;
        } else {
          state.itens.push({
            produto_id: prod.id,
            produto_nome: prod.nome,
            quantidade: qtd,
            preco_unitario: Number(prod.preco_venda),
            subtotal: qtd * Number(prod.preco_venda)
          });
        }
        adicionados.push(`➡️ *${qtd}x ${prod.nome}* (${moeda(qtd * Number(prod.preco_venda))})`);
      }

      await salvarEstado(state);
      const totalParcial = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
      await responder(
        `✅ *Itens adicionados:*\n${adicionados.join('\n')}\n\n` +
          `💰 Subtotal atual: *${moeda(totalParcial)}*\n\n` +
          `Digite outro item, *CARRINHO*, *REMOVER <nº>* ou *FINALIZAR*.`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'CONFIRMAR_QTD_ESTOQUE' && state.ajusteEstoquePendente) {
      const pend = state.ajusteEstoquePendente;
      const aceitou = /^(sim|s|quero|pode|ok|1|confirmo)$/i.test(textoNorm);
      const recusou = /^(nao|não|n|2|cancelar)$/i.test(textoNorm);

      if (!aceitou && !recusou) {
        await responder(`Responda *SIM* para adicionar *${pend.quantidade_disponivel}x ${pend.produto_nome}* ou *NÃO* para escolher outro item.`);
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      state.etapa = 'ITENS';
      state.ajusteEstoquePendente = undefined;

      if (aceitou) {
        const existente = state.itens.find((i) => i.produto_id === pend.produto_id);
        if (existente) {
          existente.quantidade += pend.quantidade_disponivel;
          existente.subtotal = existente.quantidade * existente.preco_unitario;
        } else {
          state.itens.push({
            produto_id: pend.produto_id,
            produto_nome: pend.produto_nome,
            quantidade: pend.quantidade_disponivel,
            preco_unitario: pend.preco_unitario,
            subtotal: pend.quantidade_disponivel * pend.preco_unitario
          });
        }
        await salvarEstado(state);
        const totalParcial = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
        await responder(
          `✅ Adicionado: *${pend.quantidade_disponivel}x ${pend.produto_nome}* (${moeda(pend.quantidade_disponivel * pend.preco_unitario)})\n\n` +
            `💰 Subtotal atual: *${moeda(totalParcial)}*\n\n` +
            `Digite outro item, *CARRINHO*, *REMOVER <nº>* ou *FINALIZAR*.`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      await salvarEstado(state);
      await responder('Tudo bem! Item não adicionado. Digite outro item do cardápio ou *FINALIZAR*.');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'NOME') {
      const nomeEscolhido = texto === '1' ? entrada.nome : texto;
      state.cliente = nomeEscolhido;

      // Busca automática de cliente cadastrado no sistema (por nome ou telefone)
      const { data: cliEncontrados } = await admin
        .from('clientes')
        .select('nome,telefone,endereco')
        .eq('empresa_id', empresaId)
        .ilike('nome', `%${nomeEscolhido}%`)
        .limit(1);
      const cli = (cliEncontrados && cliEncontrados[0]) as
        | { nome?: string; telefone?: string; endereco?: string }
        | undefined;

      if (cli && cli.endereco) {
        state.cliente = cli.nome || nomeEscolhido;
        if (cli.telefone && !state.telefone) state.telefone = cli.telefone;
        state.endereco = cli.endereco;
        state.etapa = 'CONFIRMAR_CADASTRO';
        await salvarEstado(state);
        await responder(
          `👋 *Encontrei seu cadastro no sistema!*\n\n` +
            `👤 *Nome:* ${state.cliente}\n` +
            `📞 *Telefone:* ${state.telefone || 'Não informado'}\n` +
            `📍 *Endereço:* ${state.endereco}\n\n` +
            `Deseja entregar neste endereço?\n` +
            `➡️ *1* - Sim, usar este endereço\n` +
            `➡️ *2* - Informar outro endereço`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      state.clienteId = await salvarOuAtualizarClienteProgressivo({
        clienteId: state.clienteId,
        nome: state.cliente,
        telefone: state.telefone
      });
      state.etapa = 'ENDERECO';
      await salvarEstado(state);
      await responder(
        `Obrigado, *${state.cliente}*!\n` +
          `Agora informe o *endereço completo para entrega* (Rua, número, bairro) e, se puder, envie também a *localização (pin do mapa)* para o motoboy:`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'CONFIRMAR_CADASTRO') {
      if (texto === '1' || upper === 'SIM') {
        state.etapa = 'PAGAMENTO';
        await salvarEstado(state);
        await responder(
          `Perfeito, endereço confirmado!\nQual será a *forma de pagamento*?\n\n` +
            `➡️ *1* - PIX\n➡️ *2* - Dinheiro\n➡️ *3* - Cartão Débito\n➡️ *4* - Cartão Crédito`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      state.etapa = 'ENDERECO';
      await salvarEstado(state);
      await responder(`Sem problemas! Informe o *novo endereço completo para entrega*:`);
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'ENDERECO') {
      if (entrada.localizacaoLink) {
        state.localizacaoLink = entrada.localizacaoLink;
        if (!state.endereco) state.endereco = `Localização: ${entrada.localizacaoLink}`;
      } else {
        state.endereco = texto;
      }
      state.clienteId = await salvarOuAtualizarClienteProgressivo({
        clienteId: state.clienteId,
        nome: state.cliente || entrada.nome,
        telefone: state.telefone,
        endereco: state.endereco
      });
      state.etapa = 'PAGAMENTO';
      await salvarEstado(state);
      await responder(
        `Endereço anotado!\nQual será a *forma de pagamento*?\n\n` +
          `➡️ *1* - PIX\n➡️ *2* - Dinheiro\n➡️ *3* - Cartão Débito\n➡️ *4* - Cartão Crédito`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'PAGAMENTO') {
      const mapaPgto: Record<string, string> = {
        '1': 'PIX',
        PIX: 'PIX',
        '2': 'Dinheiro',
        DINHEIRO: 'Dinheiro',
        '3': 'Cartão Débito',
        '4': 'Cartão Crédito'
      };
      const forma = mapaPgto[upper] || mapaPgto[texto] || '';
      if (!forma) {
        await responder('Escolha uma opção válida:\n➡️ *1* - PIX\n➡️ *2* - Dinheiro\n➡️ *3* - Cartão Débito\n➡️ *4* - Cartão Crédito');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      state.forma_pagamento = forma;
      if (forma === 'Dinheiro') {
        state.etapa = 'TROCO';
        await salvarEstado(state);
        await responder('Precisa de troco? Se sim, informe para quanto (ex.: `Troco para R$ 100`), ou digite *Não*.');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      state.etapa = 'OBS';
      await salvarEstado(state);
      await responder('📝 Alguma *observação* para o pedido? (Ex.: ponto de referência, sem gelo, interfone)\nDigite a observação ou envie *Não*.');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'TROCO') {
      state.observacoes = upper === 'NAO' || upper === 'NÃO' ? 'Sem troco' : texto;
      state.etapa = 'OBS';
      await salvarEstado(state);
      await responder('📝 Alguma *observação* para o pedido? (Ex.: ponto de referência, sem gelo, interfone)\nDigite a observação ou envie *Não*.');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'OBS') {
      const obsCli = upper === 'NAO' || upper === 'NÃO' || upper === 'N' ? '' : texto.trim();
      state.observacoes = [state.observacoes, obsCli].filter(Boolean).join(' | ');
      state.etapa = 'CONFIRMAR';
      await salvarEstado(state);
      const pgtoLabel =
        state.forma_pagamento === 'Dinheiro' && state.observacoes
          ? `Dinheiro (${state.observacoes})`
          : state.forma_pagamento || 'Dinheiro';
      await responder(montarResumoPedidoTexto(state, pgtoLabel));
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'CONFIRMAR') {
      if (texto === '2' || upper === 'ALTERAR') {
        state.etapa = 'ITENS';
        await salvarEstado(state);
        await responder(
          `✏️ *Modo de Alteração*\n\n🛍️ *Itens atuais:*\n${formatarItensComSetas(state.itens)}\n\n` +
            `Digite *REMOVER <nº>*, adicione novos itens ou digite *FINALIZAR* quando estiver tudo certo.`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (texto === '3') {
        await salvarEstado(null);
        await responder('❌ Pedido cancelado. Mande um Oi quando quiser recomeçar!');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (texto !== '1' && upper !== 'CONFIRMAR' && upper !== 'SIM') {
        await responder('Digite *1* para CONFIRMAR, *2* para ALTERAR ou *3* para CANCELAR.');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      // Limpa o estado ANTES de gravar para impedir duplicidade caso o cliente mande "1" duas vezes
      await salvarEstado(null);

      const valorProdutos = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
      const taxaEntrega = taxaDeliveryPadrao;
      const totalFinal = Number((valorProdutos + taxaEntrega).toFixed(2));
      const { data: ultimosPed } = await admin
        .from('delivery')
        .select('id,pedido')
        .eq('empresa_id', empresaId);
      let maiorNum = 0;
      let maiorDelId = 0;
      for (const r of (ultimosPed || []) as Array<{ id?: string; pedido?: string }>) {
        const m = String(r.pedido || '').trim().match(/^(\d+)/);
        if (m) maiorNum = Math.max(maiorNum, Number(m[1]) || 0);
        const mid = String(r.id || '').trim().match(/^DEL-0*(\d+)$/i);
        if (mid) maiorDelId = Math.max(maiorDelId, Number(mid[1]) || 0);
      }
      const tagBot = canal === 'telegram' ? 'BOT TG' : 'BOT ZAP';
      const numPedido = `${maiorNum + 1} (${tagBot})`;
      const deliveryId = `DEL-${String(maiorDelId + 1).padStart(4, '0')}`;
      const agoraIso = new Date().toISOString();
      const obsCombinada = [
        state.observacoes ? String(state.observacoes).trim() : '',
        state.localizacaoLink ? `Mapa: ${state.localizacaoLink}` : ''
      ]
        .filter(Boolean)
        .join(' | ');

      const { error: delErr } = await admin.from('delivery').insert({
        id: deliveryId,
        empresa_id: empresaId,
        pedido: numPedido,
        cliente: state.cliente || entrada.nome,
        telefone: state.telefone || '',
        endereco: state.endereco || '',
        status: 'PENDENTE',
        valor_produtos: valorProdutos,
        taxa_entrega: taxaEntrega,
        total: totalFinal,
        forma_pagamento: state.forma_pagamento || 'Dinheiro',
        entregador: '',
        observacoes: obsCombinada,
        data_hora: agoraIso
      });
      if (delErr) {
        await responder(`❌ Não foi possível registrar o pedido no sistema: ${delErr.message}`);
        return new Response(JSON.stringify({ ok: false, msg: delErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // Salva canal e chatId de origem para notificações de EM_ROTA e ENTREGUE
      await admin.from('config').upsert(
        {
          chave: `DELIVERY_ORIGEM_${deliveryId}`,
          valor: JSON.stringify({ canal, chatId: entrada.chatId }),
          updated_at: agoraIso
        },
        { onConflict: 'chave' }
      );

      // Garante cadastro progressivo do cliente atualizado
      await salvarOuAtualizarClienteProgressivo({
        clienteId: state.clienteId,
        nome: state.cliente || entrada.nome,
        telefone: state.telefone || '',
        endereco: state.endereco || ''
      });

      const itensRows = state.itens.map((it, i) => ({
        id: `DIT-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        delivery_id: deliveryId,
        empresa_id: empresaId,
        pedido: numPedido,
        produto_nome: it.produto_nome,
        quantidade: it.quantidade,
        preco_unitario: it.preco_unitario,
        subtotal: it.subtotal,
        hora: agoraIso
      }));
      if (itensRows.length > 0) {
        const { error: itensErr } = await admin.from('delivery_itens').insert(itensRows);
        if (itensErr) {
          await responder(`⚠️ Pedido criado, mas erro ao gravar itens: ${itensErr.message}`);
        }
      }

      if (state.forma_pagamento === 'PIX') {
        const chavePixCfg = `DELIVERY_PIX_COMPROVANTES_${empresaId.toUpperCase()}`;
        const rawPix = cfgMap.get(chavePixCfg);
        let mapaPix: Record<string, Record<string, unknown>> = {};
        try {
          if (rawPix) mapaPix = JSON.parse(rawPix) as Record<string, Record<string, unknown>>;
        } catch {
          mapaPix = {};
        }
        mapaPix[deliveryId] = {
          status: 'AGUARDANDO_COMPROVANTE',
          pedido: numPedido,
          valor: totalFinal,
          canal,
          chatId: entrada.chatId,
          criado_em: agoraIso
        };
        await admin.from('config').upsert(
          { chave: chavePixCfg, valor: JSON.stringify(mapaPix), updated_at: agoraIso },
          { onConflict: 'chave' }
        );
        await salvarEstado({
          etapa: 'COMPROVANTE_PIX',
          itens: [],
          clienteId: state.clienteId,
          cliente: state.cliente || entrada.nome,
          telefone: state.telefone || '',
          endereco: state.endereco || '',
          forma_pagamento: 'PIX',
          aguardandoComprovanteDeliveryId: deliveryId,
          aguardandoComprovantePedidoNum: numPedido,
          updatedAt: Date.now()
        });
        await responder(
          `✅ *Pedido #${numPedido} registrado!*\n\n` +
            `💠 *Dados para Pagamento PIX:*\n` +
            `• Chave PIX: \`${empresa.chave_pix || 'Solicitar ao atendente'}\`\n` +
            `• Favorecido: *${empresa.nome}*\n` +
            `• Valor Exato: *${moeda(totalFinal)}*\n\n` +
            `📎 *Envie agora o comprovante (foto, PDF ou código da transação)* por aqui para o atendente confirmar seu pedido!`
        );
      } else {
        const extrato = montarExtratoPadraoCupom({
          pedidoNum: numPedido,
          cliente: state.cliente || entrada.nome,
          telefone: state.telefone || '',
          endereco: state.endereco || '',
          itens: state.itens,
          subtotal: valorProdutos,
          taxaEntrega,
          total: totalFinal,
          formaPagamento: state.forma_pagamento || 'Dinheiro'
        });
        await responder(extrato);
      }

      // Dispara sincronização da planilha sem atrasar a resposta ao cliente
      const webappUrl =
        cfgMap.get('WEBAPP_URL') ||
        (empresaId === 'EMP-MATRIZ-DEFAULT'
          ? 'https://script.google.com/macros/s/AKfycbzsVlZgA_M9Xqf_VCmA57XHH3iEa_YHOo0-qfSNvl3F5Xrtiuf-9QJ_sm97atoPureH/exec'
          : '');
      if (webappUrl && webappUrl.startsWith('http')) {
        void fetch(webappUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'SYNC_SUPABASE_TO_SHEET',
            empresa_id: empresaId,
            origem: 'BOT_PEDIDOS',
            ts: agoraIso
          })
        }).catch(() => null);
      }

      return new Response(JSON.stringify({ ok: true, delivery_id: deliveryId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (state.etapa === 'COMPROVANTE_PIX' && state.aguardandoComprovanteDeliveryId) {
      const delId = state.aguardandoComprovanteDeliveryId;
      const pedNum = state.aguardandoComprovantePedidoNum || delId;
      const chavePixCfg = `DELIVERY_PIX_COMPROVANTES_${empresaId.toUpperCase()}`;
      const rawPix = cfgMap.get(chavePixCfg);
      let mapaPix: Record<string, Record<string, unknown>> = {};
      try {
        if (rawPix) mapaPix = JSON.parse(rawPix) as Record<string, Record<string, unknown>>;
      } catch {
        mapaPix = {};
      }
      mapaPix[delId] = {
        ...(mapaPix[delId] || {}),
        status: 'PENDENTE_CONFIRMACAO',
        comprovante: entrada.comprovante || texto,
        recebido_em: new Date().toISOString(),
        canal,
        chatId: entrada.chatId
      };
      await admin.from('config').upsert(
        { chave: chavePixCfg, valor: JSON.stringify(mapaPix), updated_at: new Date().toISOString() },
        { onConflict: 'chave' }
      );
      await salvarEstado(null);
      await responder(
        `📎 *Comprovante recebido para o Pedido #${pedNum}!*\n` +
          `Nosso atendente está conferindo o pagamento e você receberá a confirmação + extrato completo em instantes.`
      );
      if (empresa.telegram_bot_token && empresa.telegram_chat_id) {
        void enviarRespostaTelegram(
          String(empresa.telegram_bot_token),
          String(empresa.telegram_chat_id),
          `💠 *Comprovante PIX Recebido!*\nPedido: *#${pedNum}* (${delId})\nCliente: *${state.cliente || entrada.nome}*\nAcesse o módulo *Delivery* para aprovar.`
        );
      }
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, msg: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
