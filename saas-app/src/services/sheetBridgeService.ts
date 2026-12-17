import { getSupabaseConfig } from './supabaseClient';

export const DEFAULT_GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbwl48tEIgWfUd-Qfw4v9x_WbGEbwgApVPhVZLLzTVlW1Iju_hDpen5V8SY80XW2TEIJ4Q/exec';

export type SheetSyncAction =
  | 'PING'
  | 'SYNC_SUPABASE_TO_SHEET'
  | 'SYNC_SHEET_TO_SUPABASE'
  | 'SYNC_BIDIRECTIONAL'
  | 'SYNC_ITEM_PLANILHA'
  | 'INSTALAR_GATILHO'
  | 'CRIAR_PLANILHA_EMPRESA';

export type SheetItemEntidade =
  | 'produto'
  | 'produto_saldo'
  | 'cliente'
  | 'caixa'
  | 'conta_pagar'
  | 'conta_receber'
  | 'venda'
  | 'comanda'
  | 'delivery';

export interface SheetItemSyncPayload {
  entidade: SheetItemEntidade;
  operacao: 'upsert' | 'delete';
  itemId?: string;
  dados: Record<string, unknown>;
}

const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

async function enviarPostBridge(
  webappUrl: string,
  empresaId: string,
  action: SheetSyncAction,
  sessionToken?: string,
  extraPayload?: Record<string, unknown>
): Promise<boolean> {
  const url = String(webappUrl || '').trim();
  if (!url || !url.startsWith('http')) return false;

  try {
    const supaCfg = getSupabaseConfig();
    const payload = JSON.stringify({
      action,
      empresa_id: empresaId,
      supabase_url: supaCfg.url || undefined,
      supabase_key: supaCfg.anonKey || undefined,
      session_token: sessionToken || undefined,
      origem: 'WEB_SAAS_360',
      ts: new Date().toISOString(),
      ...(extraPayload || {})
    });
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: payload
    });
    if (!resp.ok) {
      console.warn('[sheetBridgeService] HTTP erro no Apps Script:', resp.status, action);
      return false;
    }
    try {
      const json = (await resp.json()) as { ok?: boolean; msg?: string };
      if (json && json.ok === false) {
        console.warn('[sheetBridgeService] Apps Script recusou ação:', action, json.msg);
        return false;
      }
    } catch (parseErr) {
      console.debug('[sheetBridgeService] resposta não-JSON do Apps Script:', parseErr);
    }
    return true;
  } catch (err) {
    console.warn('[sheetBridgeService] falha ao acionar Apps Script:', err);
    return false;
  }
}

/**
 * Dispara sincronização não-bloqueante em segundo plano (com debounce de 900ms)
 * logo após qualquer mutação realizada no novo painel Web/App.
 */
export function dispararSyncPlanilhaBackground(
  webappUrl: string,
  empresaId: string,
  action: 'SYNC_SUPABASE_TO_SHEET' | 'SYNC_BIDIRECTIONAL' = 'SYNC_SUPABASE_TO_SHEET',
  sessionToken?: string,
  extraPayload?: Record<string, unknown>
): void {
  const url = String(webappUrl || '').trim();
  if (!url || !url.startsWith('http') || !empresaId) return;

  const key = `${empresaId}:${action}`;
  const timerAnterior = debounceTimers.get(key);
  if (timerAnterior) clearTimeout(timerAnterior);

  const timer = setTimeout(() => {
    debounceTimers.delete(key);
    void enviarPostBridge(url, empresaId, action, sessionToken, extraPayload);
  }, 250);

  debounceTimers.set(key, timer);
}

/**
 * Dispara sincronização pontual de um único item alterado, sem consultar o Supabase.
 */
export function dispararSyncItemPlanilhaBackground(
  webappUrl: string,
  empresaId: string,
  itemPayload: SheetItemSyncPayload,
  sessionToken?: string,
  extraPayload?: Record<string, unknown>
): void {
  const url = String(webappUrl || '').trim();
  if (!url || !url.startsWith('http') || !empresaId) return;

  const itemKey = String(itemPayload.itemId || itemPayload.dados?.id || itemPayload.dados?.nome || 'item');
  const key = `${empresaId}:SYNC_ITEM_PLANILHA:${itemPayload.entidade}:${itemKey}`;
  const timerAnterior = debounceTimers.get(key);
  if (timerAnterior) clearTimeout(timerAnterior);

  const timer = setTimeout(() => {
    debounceTimers.delete(key);
    void enviarPostBridge(url, empresaId, 'SYNC_ITEM_PLANILHA', sessionToken, {
      ...(extraPayload || {}),
      entidade: itemPayload.entidade,
      operacao: itemPayload.operacao,
      item_id: itemKey,
      dados: itemPayload.dados
    });
  }, 200);

  debounceTimers.set(key, timer);
}

/**
 * Dispara sincronização imediata (usada pelo botão manual Sincronizar).
 */
export async function dispararSyncPlanilhaImediata(
  webappUrl: string,
  empresaId: string,
  action: 'SYNC_SUPABASE_TO_SHEET' | 'SYNC_BIDIRECTIONAL' = 'SYNC_BIDIRECTIONAL',
  sessionToken?: string,
  extraPayload?: Record<string, unknown>
): Promise<boolean> {
  return enviarPostBridge(webappUrl, empresaId, action, sessionToken, extraPayload);
}

export interface CriarPlanilhaBridgeResult {
  ok: boolean;
  msg?: string;
  driveFolderId?: string;
  driveUrl?: string;
  planilhaId?: string;
  spreadsheetUrl?: string;
}

/**
 * Solicita ao Apps Script (sem OAuth do usuário final) a criação de pasta,
 * subpastas (Backup, Notas_Fiscais, Relatorios) e Planilha Espelho já populada.
 */
export async function criarPlanilhaEmpresaViaBridge(
  webappUrl: string,
  empresaId: string,
  nomeEmpresa: string,
  sessionToken?: string
): Promise<CriarPlanilhaBridgeResult> {
  const candidatos = Array.from(
    new Set([String(webappUrl || '').trim(), DEFAULT_GAS_WEBAPP_URL].filter((u) => u.startsWith('http')))
  );
  const supaCfg = getSupabaseConfig();
  const payload = JSON.stringify({
    action: 'CRIAR_PLANILHA_EMPRESA',
    empresa_id: empresaId,
    nome_empresa: nomeEmpresa,
    supabase_url: supaCfg.url || undefined,
    supabase_key: supaCfg.anonKey || undefined,
    session_token: sessionToken || undefined,
    origem: 'WEB_SAAS_360',
    ts: new Date().toISOString()
  });

  let ultimoErro = '';
  for (const url of candidatos) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: payload
      });
      if (resp.ok) {
        const json = (await resp.json()) as CriarPlanilhaBridgeResult;
        if (json?.ok && (json.spreadsheetUrl || json.driveUrl)) {
          return json;
        }
        ultimoErro = json?.msg || 'Apps Script não retornou os links da planilha.';
        continue;
      }
      ultimoErro = `HTTP ${resp.status}`;
    } catch (err) {
      ultimoErro = err instanceof Error ? err.message : String(err);
    }
  }

  return { ok: false, msg: ultimoErro || 'Falha ao comunicar com o Google Apps Script.' };
}
