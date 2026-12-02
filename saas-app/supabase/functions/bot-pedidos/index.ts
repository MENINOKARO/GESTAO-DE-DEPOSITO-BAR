import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, type BotRuntimeContext, type BotSessionState, type UsuarioSistema } from './types.ts';
import { extrairTextoEvolution, extrairTextoTelegram, lerEstadoSessao, telefonesBrEquivalentes } from './webhookParsers.ts';
import { criarRespondedores } from './messagingClient.ts';
import { tratarComandosAdminESistema } from './adminCommands.ts';
import { processarFluxoPedidoBot } from './orderStateMachine.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ ok: false, msg: 'Secrets do Supabase ausentes.' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const urlObj = new URL(req.url);
    const canal = String(urlObj.searchParams.get('canal') || 'evolution').toLowerCase();
    const empresaId = String(urlObj.searchParams.get('empresa_id') || '').trim();
    if (!empresaId) {
      return new Response(JSON.stringify({ ok: false, msg: 'empresa_id obrigatório na URL do webhook.' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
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
      admin.from('config').select('chave,valor').in('chave', [
        `BOT_STATE_${empresaId}_${entrada.chatId}`, `EVO_CFG_${empresaId}`,
        `PRODUTOS_VALIDADE_${empresaId.toUpperCase()}`, `USUARIOS_CONTATOS_${empresaId.toUpperCase()}`,
        `EMPRESA_LOGO_${empresaId.toUpperCase()}`, `TAXA_DELIVERY_PADRAO_${empresaId.toUpperCase()}`,
        `DELIVERY_PIX_COMPROVANTES_${empresaId.toUpperCase()}`, `AVALIACOES_ATENDIMENTO_${empresaId.toUpperCase()}`,
        'LOGO_EMPRESA', 'TAXA_DELIVERY_PADRAO', 'SAAS_MASTER_CONFIG', 'WEBAPP_URL'
      ]),
      admin.from('usuarios').select('id,username,nome,perfil,ativo,telegram_chat_id').eq('empresa_id', empresaId).eq('ativo', true)
    ]);

    if (!empresa || String(empresa.status_assinatura || '').toUpperCase() === 'BLOQUEADO') {
      return new Response(JSON.stringify({ ok: false, msg: 'Empresa inativa ou bloqueada.' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const cfgMap = new Map<string, string>();
    for (const r of (cfgRows || []) as Array<{ chave: string; valor: string }>) cfgMap.set(r.chave, r.valor);

    const logoEmpresa = cfgMap.get(`EMPRESA_LOGO_${empresaId.toUpperCase()}`) || cfgMap.get('LOGO_EMPRESA') || '';
    const taxaDeliveryPadrao = Math.max(0, Number(cfgMap.get(`TAXA_DELIVERY_PADRAO_${empresaId.toUpperCase()}`) ?? cfgMap.get('TAXA_DELIVERY_PADRAO') ?? 0) || 0);
    const { responder, responderLogo } = criarRespondedores(canal, empresaId, empresa, cfgMap, body, entrada, logoEmpresa);

    const stateKey = `BOT_STATE_${empresaId}_${entrada.chatId}`;
    const msgLockKey = `BOT_MSG_${empresaId}_${entrada.msgId}`;
    const { state } = lerEstadoSessao(cfgMap, stateKey);

    if (entrada.msgId && entrada.msgId !== 'EVO_' && entrada.msgId !== 'TG_') {
      if (state?.lastMsgId === entrada.msgId) {
        return new Response(JSON.stringify({ ok: true, deduplicated: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const { data: msgJaFoi } = await admin.from('config').select('chave').eq('chave', msgLockKey).maybeSingle();
      if (msgJaFoi) {
        return new Response(JSON.stringify({ ok: true, deduplicated: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      await admin.from('config').upsert({ chave: msgLockKey, valor: String(Date.now()), updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    }

    let validadesMap: Record<string, string> = {};
    try { const raw = cfgMap.get(`PRODUTOS_VALIDADE_${empresaId.toUpperCase()}`); if (raw) validadesMap = JSON.parse(raw); } catch { /* fallback vazio */ }
    let contatosUsrMap: Record<string, { telegram_chat_id?: string; whatsapp_id?: string }> = {};
    try { const raw = cfgMap.get(`USUARIOS_CONTATOS_${empresaId.toUpperCase()}`); if (raw) contatosUsrMap = JSON.parse(raw); } catch { /* fallback vazio */ }

    const catalogo = ((produtos || []) as Array<{ id: string; nome: string; preco_venda: number; estoque_atual: number }>)
      .filter((p) => Number(p.preco_venda) > 0 && Number(p.estoque_atual) > 0)
      .map((p) => ({ ...p, data_validade: validadesMap[p.id] || '' }));

    if (canal === 'telegram' && entrada.chatId) {
      await admin.from('config').upsert({ chave: `TG_ULTIMO_CHAT_${empresaId}`, valor: JSON.stringify({ chatId: entrada.chatId, nome: entrada.nome, updatedAt: Date.now() }), updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    }

    const numRemetente = entrada.telefone.replace(/\D/g, '');
    const listaUsuarios = (usuariosRows || []) as UsuarioSistema[];
    const usuarioSistema = listaUsuarios.find((u) => {
      if (canal === 'telegram') {
        const tg = String(u.telegram_chat_id || contatosUsrMap[u.id]?.telegram_chat_id || '').trim();
        return tg !== '' && tg === entrada.chatId;
      }
      const zap = String(contatosUsrMap[u.id]?.whatsapp_id || '').replace(/\D/g, '');
      return zap !== '' && telefonesBrEquivalentes(zap, numRemetente);
    }) || null;

    const salvarEstado = async (novoEstado: BotSessionState | null) => {
      if (!novoEstado) { await admin.from('config').delete().eq('chave', stateKey); return; }
      novoEstado.updatedAt = Date.now();
      if (entrada.msgId) novoEstado.lastMsgId = entrada.msgId;
      await admin.from('config').upsert({ chave: stateKey, valor: JSON.stringify(novoEstado), updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    };

    const ctx: BotRuntimeContext = { admin, empresaId, canal, entrada, empresa, cfgMap, catalogo, logoEmpresa, taxaDeliveryPadrao, stateKey, state, responder, responderLogo };
    if (usuarioSistema) {
      const adminResp = await tratarComandosAdminESistema(ctx, usuarioSistema, salvarEstado);
      if (adminResp) return adminResp;
    }
    return await processarFluxoPedidoBot(ctx, usuarioSistema, salvarEstado);
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, msg: String(err) }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
