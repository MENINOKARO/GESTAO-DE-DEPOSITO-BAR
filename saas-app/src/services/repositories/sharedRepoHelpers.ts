import type {
  Cliente,
  ConfigsSistemaExtras,
  DeliveryPedido,
  Empresa,
  Produto,
  SessaoAtiva,
  UnidadeResumo,
  Usuario
} from '../../types/domain';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  setSupabaseTenantHeaders
} from '../supabaseClient';
import { enviarMensagemTelegram } from '../telegramService';
import {
  DEFAULT_GAS_WEBAPP_URL,
  dispararSyncItemPlanilhaBackground,
  dispararSyncPlanilhaBackground,
  type SheetItemSyncPayload
} from '../sheetBridgeService';
import { registrarErroOperacional } from '../loggerService';
import {
  loadLocalDb,
  saveLocalDb
} from './localDbSeed';

export const SESSION_LOCAL_KEY = 'gn360_session_v2';

export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;

export const LAST_ACTIVITY_STORAGE_KEY = 'gn360_last_activity_at';

export const CONFIG_EXTRAS_PREFIX = 'gn360_cfg_extras_';

export const webappUrlCachePorEmpresa = new Map<string, string>();


const LEGACY_GAS_WEBAPP_URLS = new Set([
  'https://script.google.com/macros/s/AKfycbzsVlZgA_M9Xqf_VCmA57XHH3iEa_YHOo0-qfSNvl3F5Xrtiuf-9QJ_sm97atoPureH/exec'
]);

export function registrarWebappUrlEmpresa(empresaId: string, url: string): void {
  const limpa = String(url || '').trim();
  if (limpa && !LEGACY_GAS_WEBAPP_URLS.has(limpa)) {
    webappUrlCachePorEmpresa.set(empresaId, limpa);
  }
}


export function carregarConfigsExtrasLocal(empresaId: string): ConfigsSistemaExtras {
  const defaults: ConfigsSistemaExtras = {
    permitirEstoqueNegativo: false,
    driveUrl: '',
    spreadsheetUrl: '',
    webappUrl: empresaId === 'EMP-MATRIZ-DEFAULT' ? DEFAULT_GAS_WEBAPP_URL : '',
    autoRefresh: true,
    intervaloRefreshMin: 5,
    backupAuto: true,
    taxaDeliveryPadrao: 5,
    descontoMaximoDinheiroPct: 0,
    logoUrl: ''
  };
  try {
    const raw = localStorage.getItem(CONFIG_EXTRAS_PREFIX + empresaId);
    if (raw) {
      const parsed = { ...defaults, ...(JSON.parse(raw) as Partial<ConfigsSistemaExtras>) };
      if (parsed.webappUrl && LEGACY_GAS_WEBAPP_URLS.has(String(parsed.webappUrl).trim())) {
        parsed.webappUrl = DEFAULT_GAS_WEBAPP_URL;
        localStorage.setItem(CONFIG_EXTRAS_PREFIX + empresaId, JSON.stringify(parsed));
      }
      return parsed;
    }
  } catch (err) {
    registrarErroOperacional('dataRepository.carregarConfigsExtrasLocal', err, undefined, 'aviso');
    // ignore storage errors
  }
  return defaults;
}


export function salvarConfigsExtrasLocal(empresaId: string, extras: Partial<ConfigsSistemaExtras>): void {
  const atual = carregarConfigsExtrasLocal(empresaId);
  localStorage.setItem(CONFIG_EXTRAS_PREFIX + empresaId, JSON.stringify({ ...atual, ...extras }));
  if (extras.webappUrl) {
    registrarWebappUrlEmpresa(empresaId, extras.webappUrl);
  }
}


export function obterWebappUrlSyncEmpresa(sessao: SessaoAtiva): string {
  const empId = sessao.unidadeAtivaId;
  const candidatos = [
    webappUrlCachePorEmpresa.get(empId),
    carregarConfigsExtrasLocal(empId).webappUrl,
    empId === 'EMP-MATRIZ-DEFAULT' || sessao.empresa.tipo === 'MATRIZ'
      ? DEFAULT_GAS_WEBAPP_URL
      : ''
  ];
  for (const cand of candidatos) {
    const limpa = String(cand || '').trim();
    if (limpa.startsWith('http') && !LEGACY_GAS_WEBAPP_URLS.has(limpa)) return limpa;
  }
  return '';
}


export const lastAutoSyncSheetByEmpresa = new Map<string, number>();


export function notificarPlanilhaPosMutacao(sessao: SessaoAtiva): void {
  if (sessao.modoBanco !== 'SUPABASE') return;
  const url = obterWebappUrlSyncEmpresa(sessao);
  if (url) {
    lastAutoSyncSheetByEmpresa.set(sessao.unidadeAtivaId, Date.now());
    const planilhaId = sessao.empresa?.planilha_espelho_id || undefined;
    dispararSyncPlanilhaBackground(
      url,
      sessao.unidadeAtivaId,
      'SYNC_SUPABASE_TO_SHEET',
      sessao.token,
      planilhaId ? { planilha_id: planilhaId } : undefined
    );
  }
}

export function notificarItemPlanilhaPosMutacao(
  sessao: SessaoAtiva,
  itemPayload: SheetItemSyncPayload
): void {
  if (sessao.modoBanco !== 'SUPABASE') return;
  const url = obterWebappUrlSyncEmpresa(sessao);
  if (!url) return;
  lastAutoSyncSheetByEmpresa.set(sessao.unidadeAtivaId, Date.now());
  const planilhaId = sessao.empresa?.planilha_espelho_id || undefined;
  dispararSyncItemPlanilhaBackground(
    url,
    sessao.unidadeAtivaId,
    itemPayload,
    sessao.token,
    planilhaId ? { planilha_id: planilhaId } : undefined
  );
}


export function getTenantSupabaseClient(sessao: SessaoAtiva) {
  if (sessao.modoBanco !== 'SUPABASE' || !isSupabaseConfigured()) return null;
  setSupabaseTenantHeaders(sessao.token, sessao.unidadeAtivaId);
  return getSupabaseClient();
}


export function ehLembrarSessaoAtiva(): boolean {
  return Boolean(localStorage.getItem(SESSION_LOCAL_KEY));
}

// SHA-256 hex de 'admin123'

export function buildUnidadesResumo(empresas: Empresa[], usuario: Usuario): UnidadeResumo[] {
  const perfil = String(usuario.perfil || '').toUpperCase();
  let filtradas: Empresa[] = [];

  if (perfil === 'ADMIN') {
    filtradas = empresas;
  } else if (perfil === 'DONO') {
    filtradas = empresas.filter((e) => e.grupo_id === usuario.grupo_id);
  } else {
    filtradas = empresas.filter((e) => e.id === usuario.empresa_id);
  }

  return filtradas
    .slice()
    .sort((a, b) => (a.tipo === 'MATRIZ' && b.tipo !== 'MATRIZ' ? -1 : 1))
    .map((e) => ({
      id: e.id,
      nome: e.nome,
      tipo: e.tipo,
      grupo_id: e.grupo_id,
      ehMatriz: e.tipo === 'MATRIZ'
    }));
}


export function lerJsonLocalStorage<T>(chave: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(chave);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    registrarErroOperacional('dataRepository.lerJsonLocalStorage', err, undefined, 'aviso');
    return fallback;
  }
}


export function gravarJsonLocalStorage<T>(chave: string, val: T): void {
  try {
    localStorage.setItem(chave, JSON.stringify(val));
  } catch (err) {
    registrarErroOperacional('dataRepository.gravarJsonLocalStorage', err, undefined, 'aviso');
    // ignore storage quota errors
  }
}


export async function lerChaveConfigSaas<T>(
  client: ReturnType<typeof getTenantSupabaseClient>,
  chaveConfig: string,
  chaveLocal: string,
  fallback: T
): Promise<T> {
  if (client) {
    try {
      const { data } = await client
        .from('config')
        .select('valor')
        .eq('chave', chaveConfig)
        .maybeSingle();
      if (data && (data as { valor?: string }).valor) {
        const parsed = JSON.parse(String((data as { valor: string }).valor)) as T;
        gravarJsonLocalStorage(chaveLocal, parsed);
        return parsed;
      }
    } catch (err) {
      registrarErroOperacional('dataRepository.lerChaveConfigSaas', err, undefined, 'aviso');
      // fallback local
    }
  }
  return lerJsonLocalStorage<T>(chaveLocal, fallback);
}


export async function gravarChaveConfigSaas<T>(
  client: ReturnType<typeof getTenantSupabaseClient>,
  chaveConfig: string,
  chaveLocal: string,
  valor: T
): Promise<void> {
  gravarJsonLocalStorage(chaveLocal, valor);
  if (client) {
    try {
      await client.from('config').upsert(
        {
          chave: chaveConfig,
          valor: JSON.stringify(valor),
          updated_at: new Date().toISOString()
        },
        { onConflict: 'chave' }
      );
    } catch (err) {
      registrarErroOperacional('dataRepository.gravarChaveConfigSaas', err, undefined, 'aviso');
      // ignore if config table is restricted
    }
  }
}


export async function gerarProximoIdSequencial(
  client: ReturnType<typeof getTenantSupabaseClient>,
  tabela: 'produtos' | 'delivery' | 'comandas' | 'clientes' | 'usuarios' | 'compras' | 'vendas' | 'fluxo_caixa' | 'recebiveis',
  prefixo: string,
  empId: string,
  digitos = 4
): Promise<string> {
  const empTag = empId && empId !== 'EMP-MATRIZ-DEFAULT'
    ? empId.replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase()
    : '';
  const prefixoEfetivo = empTag ? `${prefixo}-${empTag}` : prefixo;

  let maxNum = 0;
  const rx = new RegExp(`^${prefixoEfetivo}-0*(\\d+)$`, 'i');
  const extrair = (txt: string) => {
    const m = String(txt || '').trim().match(rx);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  };
  if (client) {
    const { data } = await client.from(tabela).select('id').eq('empresa_id', empId);
    ((data || []) as Array<{ id: string }>).forEach((r) => extrair(r.id));
  } else {
    const db = loadLocalDb();
    const lista =
      tabela === 'produtos'
        ? db.produtos
        : tabela === 'delivery'
        ? db.delivery
        : tabela === 'comandas'
        ? db.comandas
        : tabela === 'clientes'
        ? db.clientes
        : tabela === 'usuarios'
        ? db.usuarios
        : tabela === 'vendas'
        ? db.vendas
        : tabela === 'fluxo_caixa'
        ? db.caixa
        : tabela === 'recebiveis'
        ? db.contasReceber
        : db.compras || [];
    lista.filter((item) => item.empresa_id === empId).forEach((item) => extrair(item.id));
  }
  return `${prefixoEfetivo}-${String(maxNum + 1).padStart(digitos, '0')}`;
}


export async function higienizarIdsDeliveryGenericos(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  deliverys: DeliveryPedido[]
): Promise<DeliveryPedido[]> {
  const genericos = deliverys.filter((d) => !/^DEL-\d{4,}$/i.test(String(d.id || '').trim()));
  if (genericos.length === 0) return deliverys;

  let maxDel = 0;
  for (const d of deliverys) {
    const m = String(d.id || '').trim().match(/^DEL-0*(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxDel) maxDel = n;
    }
  }

  const mapaId = new Map<string, string>();
  const atualizados = deliverys.map((d) => {
    if (/^DEL-\d{4,}$/i.test(String(d.id || '').trim())) return d;
    maxDel += 1;
    const novoId = `DEL-${String(maxDel).padStart(4, '0')}`;
    mapaId.set(d.id, novoId);
    return { ...d, id: novoId };
  });

  if (client) {
    for (const [antigoId, novoId] of mapaId.entries()) {
      const alvo = deliverys.find((d) => d.id === antigoId);
      if (!alvo) continue;
      const { itens: _om, ...rowSemItens } = alvo;
      void _om;
      const { error: insErr } = await client
        .from('delivery')
        .upsert({ ...rowSemItens, id: novoId }, { onConflict: 'id' });
      if (!insErr) {
        await client.from('delivery_itens').update({ delivery_id: novoId }).eq('empresa_id', empId).eq('delivery_id', antigoId);
        await client.from('delivery').delete().eq('id', antigoId).eq('empresa_id', empId);
      }
    }
  } else {
    const db = loadLocalDb();
    db.delivery = (db.delivery || []).map((d) =>
      d.empresa_id === empId && mapaId.has(d.id) ? { ...d, id: mapaId.get(d.id)! } : d
    );
    saveLocalDb(db);
  }
  return atualizados;
}


export async function gerarProximoIdProduto(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string
): Promise<string> {
  return gerarProximoIdSequencial(client, 'produtos', 'PRD', empId, 4);
}


export async function higienizarIdsProdutosGenericos(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  produtos: Produto[]
): Promise<Produto[]> {
  const genericos = produtos.filter((p) => !/^PRD-\d{4,}$/i.test(String(p.id || '').trim()));
  if (genericos.length === 0) return produtos;

  let maxPrd = 0;
  for (const p of produtos) {
    const m = String(p.id || '').trim().match(/^PRD-0*(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxPrd) maxPrd = n;
    }
  }

  const mapaId = new Map<string, string>();
  const atualizados = produtos.map((p) => {
    if (/^PRD-\d{4,}$/i.test(String(p.id || '').trim())) return p;
    maxPrd += 1;
    const novoId = `PRD-${String(maxPrd).padStart(4, '0')}`;
    mapaId.set(p.id, novoId);
    return { ...p, id: novoId };
  });

  if (client) {
    for (const [antigoId, novoId] of mapaId.entries()) {
      const alvo = produtos.find((p) => p.id === antigoId);
      if (!alvo) continue;
      const { data_validade: _dv, disponibilidade: _disp, ...rowSemValidade } = alvo;
      const { error: insErr } = await client
        .from('produtos')
        .upsert({ ...rowSemValidade, id: novoId }, { onConflict: 'id' });
      if (!insErr) {
        await Promise.all([
          client.from('vendas').update({ produto_id: novoId }).eq('empresa_id', empId).eq('produto_id', antigoId),
          client.from('comanda_itens').update({ produto_id: novoId }).eq('empresa_id', empId).eq('produto_id', antigoId),
          client.from('delivery_itens').update({ produto_id: novoId }).eq('empresa_id', empId).eq('produto_id', antigoId)
        ]);
        await client.from('produtos').delete().eq('id', antigoId).eq('empresa_id', empId);
      }
    }
  } else {
    const db = loadLocalDb();
    db.produtos = db.produtos.map((p) =>
      p.empresa_id === empId && mapaId.has(p.id) ? { ...p, id: mapaId.get(p.id)! } : p
    );
    saveLocalDb(db);
  }
  return atualizados;
}


export async function deduplicarUsuariosEmpresa(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  usuarios: Usuario[],
  sessaoUsuarioId: string
): Promise<Usuario[]> {
  if (usuarios.length <= 1) return usuarios;
  const ordenados = [...usuarios].sort((a, b) => {
    const aLogado = a.id === sessaoUsuarioId ? 1 : 0;
    const bLogado = b.id === sessaoUsuarioId ? 1 : 0;
    if (aLogado !== bLogado) return bLogado - aLogado;
    const aPadrao = /^USR-\d{4,}$/i.test(a.id) ? 1 : 0;
    const bPadrao = /^USR-\d{4,}$/i.test(b.id) ? 1 : 0;
    if (aPadrao !== bPadrao) return bPadrao - aPadrao;
    return a.id.localeCompare(b.id);
  });

  const vistos = new Set<string>();
  const unicos: Usuario[] = [];
  const idsRemover: string[] = [];

  for (const u of ordenados) {
    if (u.perfil === 'ADMIN' || u.id === sessaoUsuarioId) {
      const kAdm = `${String(u.nome || '').trim().toLowerCase()}|${u.perfil}`;
      vistos.add(kAdm);
      unicos.push(u);
      continue;
    }
    const chave = `${String(u.nome || u.username || u.id).trim().toLowerCase()}|${String(u.perfil || '').toUpperCase()}`;
    if (vistos.has(chave)) {
      idsRemover.push(u.id);
    } else {
      vistos.add(chave);
      unicos.push(u);
    }
  }

  if (idsRemover.length > 0 && client) {
    for (let i = 0; i < idsRemover.length; i += 20) {
      const lote = idsRemover.slice(i, i + 20);
      await client.from('usuarios').delete().eq('empresa_id', empId).in('id', lote);
    }
  }
  return unicos;
}


export async function higienizarIdsUsuariosGenericos(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  usuarios: Usuario[],
  sessaoUsuarioId: string
): Promise<Usuario[]> {
  const genericos = usuarios.filter(
    (u) =>
      u.perfil !== 'ADMIN' &&
      u.id !== sessaoUsuarioId &&
      !/^USR-\d{4,}$/i.test(String(u.id || '').trim())
  );
  if (genericos.length === 0) return usuarios;

  let maxUsr = 0;
  for (const u of usuarios) {
    const m = String(u.id || '').trim().match(/^USR-0*(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxUsr) maxUsr = n;
    }
  }

  const mapaId = new Map<string, string>();
  const atualizados = usuarios.map((u) => {
    if (
      u.perfil === 'ADMIN' ||
      u.id === sessaoUsuarioId ||
      /^USR-\d{4,}$/i.test(String(u.id || '').trim())
    ) {
      return u;
    }
    maxUsr += 1;
    const novoId = `USR-${String(maxUsr).padStart(4, '0')}`;
    mapaId.set(u.id, novoId);
    return { ...u, id: novoId };
  });

  if (client) {
    const keyUsr = `USUARIOS_CONTATOS_${empId.toUpperCase()}`;
    const localKeyUsr = `gn360_usr_contatos_${empId}`;
    const contatosMapa = await lerChaveConfigSaas<
      Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>
    >(client, keyUsr, localKeyUsr, {});
    let contatosAlterados = false;

    for (const [antigoId, novoId] of mapaId.entries()) {
      const { data: rowOrig } = await client
        .from('usuarios')
        // allow-select-star: migração de ID de usuário exige cópia integral da linha (incluindo senha_hash)
        .select('*')
        .eq('id', antigoId)
        .eq('empresa_id', empId)
        .maybeSingle();
      if (!rowOrig) continue;
      const { error: insErr } = await client
        .from('usuarios')
        .upsert({ ...(rowOrig as Record<string, unknown>), id: novoId }, { onConflict: 'id' });
      if (!insErr) {
        try {
          await client.from('sessoes').update({ usuario_id: novoId }).eq('usuario_id', antigoId);
        } catch (err) {
          registrarErroOperacional('dataRepository.higienizarIdsUsuariosGenericos', err, undefined, 'aviso');
          // ignore
        }
        if (contatosMapa[antigoId]) {
          contatosMapa[novoId] = contatosMapa[antigoId];
          delete contatosMapa[antigoId];
          contatosAlterados = true;
        }
        await client.from('usuarios').delete().eq('id', antigoId).eq('empresa_id', empId);
      }
    }
    if (contatosAlterados) {
      await gravarChaveConfigSaas(client, keyUsr, localKeyUsr, contatosMapa);
    }
  } else {
    const db = loadLocalDb();
    db.usuarios = db.usuarios.map((u) =>
      u.empresa_id === empId && mapaId.has(u.id) ? { ...u, id: mapaId.get(u.id)! } : u
    );
    saveLocalDb(db);
  }
  return atualizados;
}


export async function higienizarIdsClientesGenericos(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  clientes: Cliente[]
): Promise<Cliente[]> {
  const genericos = clientes.filter((c) => !/^CLI-\d{4,}$/i.test(String(c.id || '').trim()));
  if (genericos.length === 0) return clientes;

  let maxCli = 0;
  for (const c of clientes) {
    const m = String(c.id || '').trim().match(/^CLI-0*(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxCli) maxCli = n;
    }
  }

  const mapaId = new Map<string, string>();
  const atualizados = clientes.map((c) => {
    if (/^CLI-\d{4,}$/i.test(String(c.id || '').trim())) return c;
    maxCli += 1;
    const novoId = `CLI-${String(maxCli).padStart(4, '0')}`;
    mapaId.set(c.id, novoId);
    return { ...c, id: novoId };
  });

  if (client) {
    for (const [antigoId, novoId] of mapaId.entries()) {
      const alvo = clientes.find((c) => c.id === antigoId);
      if (!alvo) continue;
      const { error: insErr } = await client
        .from('clientes')
        .upsert({ ...alvo, id: novoId }, { onConflict: 'id' });
      if (!insErr) {
        await client.from('clientes').delete().eq('id', antigoId).eq('empresa_id', empId);
      }
    }
  } else {
    const db = loadLocalDb();
    db.clientes = db.clientes.map((c) =>
      c.empresa_id === empId && mapaId.has(c.id) ? { ...c, id: mapaId.get(c.id)! } : c
    );
    saveLocalDb(db);
  }
  return atualizados;
}


export async function gerarProximoIdContaPagar(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  fornecedor: string,
  tipoDespesa?: 'AVULSA' | 'FIXA'
): Promise<string> {
  if (tipoDespesa === 'FIXA') {
    const slug = fornecedor
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return `FIXA_${slug || 'DESPESA'}`;
  }

  let maxAvulsa = 0;
  if (client) {
    const { data } = await client
      .from('contas_a_pagar')
      .select('id')
      .eq('empresa_id', empId);
    for (const row of (data || []) as Array<{ id: string }>) {
      const m = String(row.id || '').match(/^AVULSA_0*(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxAvulsa) maxAvulsa = n;
      }
    }
  } else {
    const db = loadLocalDb();
    for (const c of db.contasPagar.filter((x) => x.empresa_id === empId)) {
      const m = String(c.id || '').match(/^AVULSA_0*(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxAvulsa) maxAvulsa = n;
      }
    }
  }
  return `AVULSA_${String(maxAvulsa + 1).padStart(4, '0')}`;
}


export async function gerarProximoIdCompra(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string
): Promise<string> {
  let maxCpr = 0;
  const extrairCpr = (txt: string) => {
    const m = String(txt || '').match(/CPR0*(\d+)/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxCpr) maxCpr = n;
    }
  };
  if (client) {
    const [rCp, rCmp] = await Promise.all([
      client.from('contas_a_pagar').select('id').eq('empresa_id', empId),
      client.from('compras').select('id,nota_fiscal').eq('empresa_id', empId)
    ]);
    ((rCp.data || []) as Array<{ id: string }>).forEach((r) => extrairCpr(r.id));
    ((rCmp.data || []) as Array<{ id: string; nota_fiscal?: string }>).forEach((r) => {
      extrairCpr(r.id);
      extrairCpr(r.nota_fiscal || '');
    });
  }
  return `CPR${String(maxCpr + 1).padStart(2, '0')}`;
}


export function calcularProximoNumeroSequencial(
  pedidos: Array<string | number | null | undefined>
): string {
  let maxNum = 0;
  for (const raw of pedidos) {
    const txt = String(raw ?? '').trim();
    if (/^\d+$/.test(txt)) {
      const n = parseInt(txt, 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return String(maxNum + 1);
}


export function formatarCodigoPedidoPadrao(prefixo: 'C' | 'D', pedido: string | number): string {
  const raw = String(pedido ?? '').trim();
  const botMatch = raw.match(/^(?:D\s*-\s*0*)?(\d+)\s*\(?(BOT\s*)?(ZAP|TG)\)?$/i);
  if (botMatch) {
    return `${prefixo} - ${String(Number(botMatch[1])).padStart(4, '0')} ${botMatch[3].toUpperCase()}`;
  }
  const m = raw.match(/^(?:C\s*-\s*0*|D\s*-\s*0*|#)?(\d+)$/i);
  if (m) {
    return `${prefixo} - ${String(Number(m[1])).padStart(4, '0')}`;
  }
  return raw;
}


export async function gerarProximoIdVendaBalcao(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string
): Promise<string> {
  let maxNum = 0;
  if (client) {
    const { data } = await client
      .from('vendas')
      .select('pedido_id')
      .eq('empresa_id', empId)
      .ilike('pedido_id', 'B%');
    for (const r of (data || []) as Array<{ pedido_id?: string }>) {
      const m = String(r.pedido_id || '').trim().match(/^B\s*-\s*0*(\d+)$/i);
      if (m) maxNum = Math.max(maxNum, Number(m[1]) || 0);
    }
  }
  return `B - ${String(maxNum + 1).padStart(4, '0')}`;
}


export function gerarProtocoloConferencia(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `CONF-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}


export async function gerarProximoIdContasReceber(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string
): Promise<string> {
  let maxSeq = 0;
  if (client) {
    const { data } = await client
      .from('contas_a_receber')
      .select('id')
      .eq('empresa_id', empId);
    for (const row of (data || []) as Array<{ id: string }>) {
      const m = String(row.id || '').match(/^CR-0*(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    }
  }
  return `CR-${String(maxSeq + 1).padStart(6, '0')}`;
}


export function normalizarNomeClienteChave(nome?: string): string {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}


export function normalizarTelefoneDigitos(telefone?: string): string {
  const digits = String(telefone || '').replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('55')) {
    return digits.slice(2);
  }
  return digits;
}


export async function enviarMensagemCanalPedido(
  sessao: SessaoAtiva,
  pedido: DeliveryPedido,
  texto: string
): Promise<{ ok: boolean; viaApi: boolean; waUrl?: string }> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  let canal = '';
  let chatId = '';
  if (client) {
    try {
      const { data } = await client
        .from('config')
        .select('valor')
        .eq('chave', `DELIVERY_ORIGEM_${pedido.id}`)
        .maybeSingle();
      if (data && (data as { valor?: string }).valor) {
        const parsed = JSON.parse(String((data as { valor: string }).valor)) as {
          canal?: string;
          chatId?: string;
        };
        canal = String(parsed.canal || '');
        chatId = String(parsed.chatId || '');
      }
    } catch (err) {
      registrarErroOperacional('dataRepository.enviarMensagemCanalPedido', err, undefined, 'aviso');
      // ignore
    }
  }

  if (canal === 'telegram' && chatId && sessao.empresa.telegram_bot_token) {
    await enviarMensagemTelegram(
      { telegram_bot_token: sessao.empresa.telegram_bot_token, telegram_chat_id: chatId },
      texto.replace(/\*([^*]+)\*/g, '<b>$1</b>')
    );
    return { ok: true, viaApi: true };
  }

  const digits = String(pedido.telefone || chatId || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    const numero = digits.startsWith('55') ? digits : `55${digits}`;
    const evoUrl = String(localStorage.getItem(`gn360_evo_url_${empId}`) || '').trim();
    const evoInst = String(localStorage.getItem(`gn360_evo_inst_${empId}`) || '').trim();
    const evoKey = String(localStorage.getItem(`gn360_evo_key_${empId}`) || '').trim();
    if (evoUrl && evoInst && evoKey) {
      try {
        const r = await fetch(
          `${evoUrl.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(evoInst)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: evoKey },
            body: JSON.stringify({ number: numero, text: texto })
          }
        );
        if (r.ok) return { ok: true, viaApi: true };
      } catch (err) {
        registrarErroOperacional('dataRepository.enviarMensagemCanalPedido', err, undefined, 'aviso');
        // fallback waUrl
      }
    }
    return { ok: true, viaApi: false, waUrl: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` };
  }
  return { ok: false, viaApi: false };
}


function hasBrowserStorage(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

export function registrarAtividadeUsuarioLocal(now = Date.now()): void {
  if (!hasBrowserStorage()) return;
  try {
    localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
  } catch (err) {
    registrarErroOperacional('sharedRepoHelpers.registrarAtividadeUsuarioLocal', err, undefined, 'aviso');
  }
}

export function sessaoExpirouPorInatividade(now = Date.now()): boolean {
  if (!hasBrowserStorage()) return false;
  try {
    const raw = localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
    if (!raw) return false;
    const last = Number(raw);
    if (!Number.isFinite(last) || last <= 0) return false;
    return now - last >= SESSION_IDLE_TIMEOUT_MS;
  } catch (err) {
    registrarErroOperacional('sharedRepoHelpers.sessaoExpirouPorInatividade', err, undefined, 'aviso');
    return false;
  }
}

export function salvarSessaoLocal(sessao: SessaoAtiva, lembrar: boolean): void {
  if (!hasBrowserStorage()) return;
  try {
    if (lembrar) {
      localStorage.setItem(SESSION_LOCAL_KEY, JSON.stringify(sessao));
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(SESSION_LOCAL_KEY);
    } else {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(SESSION_LOCAL_KEY, JSON.stringify(sessao));
      }
      localStorage.removeItem(SESSION_LOCAL_KEY);
    }
    registrarAtividadeUsuarioLocal();
  } catch (err) {
    registrarErroOperacional('sharedRepoHelpers.salvarSessaoLocal', err, undefined, 'aviso');
  }
}

export function recuperarSessaoLocal(): SessaoAtiva | null {
  if (!hasBrowserStorage()) return null;
  try {
    const raw =
      localStorage.getItem(SESSION_LOCAL_KEY) ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SESSION_LOCAL_KEY) : null);
    if (!raw) return null;
    if (sessaoExpirouPorInatividade()) {
      limparSessaoLocal();
      return null;
    }
    const sessao = JSON.parse(raw) as SessaoAtiva;
    if (isSupabaseConfigured() && sessao.modoBanco !== 'SUPABASE') {
      limparSessaoLocal();
      return null;
    }
    if (!localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)) {
      registrarAtividadeUsuarioLocal();
    }
    if (sessao.modoBanco === 'SUPABASE') {
      setSupabaseTenantHeaders(sessao.token, sessao.unidadeAtivaId);
    }
    return sessao;
  } catch (err) {
    registrarErroOperacional('dataRepository.recuperarSessaoLocal', err, undefined, 'critico');
    return null;
  }
}

export function limparSessaoLocal(): void {
  if (hasBrowserStorage()) {
    try {
      localStorage.removeItem(SESSION_LOCAL_KEY);
      localStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(SESSION_LOCAL_KEY);
    } catch (err) {
      registrarErroOperacional('sharedRepoHelpers.limparSessaoLocal', err, undefined, 'aviso');
    }
  }
  setSupabaseTenantHeaders('', '');
}
