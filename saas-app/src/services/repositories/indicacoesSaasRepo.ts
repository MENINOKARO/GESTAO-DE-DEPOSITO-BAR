import type {
  ConfigMasterSaas,
  SessaoAtiva
} from '../../types/domain';
import {
  formatarDataBr,
  formatarMoeda
} from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';
import {
  loadLocalDb,
  saveLocalDb
} from './localDbSeed';
import {
  getTenantSupabaseClient,
  lerJsonLocalStorage,
  lerChaveConfigSaas,
  gravarChaveConfigSaas
} from './sharedRepoHelpers';

export const SAAS_INDICACOES_CFG_KEY = 'SAAS_INDICACOES_V1';

export const SAAS_INDICACOES_LOCAL_KEY = 'saas_indicacoes_v1';


export interface RegistroIndicacaoSaas {
  indicado_empresa_id: string;
  indicador_empresa_id: string;
  codigo_usado: string;
  criado_em: string;
  creditado: boolean;
  creditado_em?: string;
}


export interface LedgerIndicacoesSaas {
  codigos_por_empresa: Record<string, string>;
  creditos_por_empresa: Record<string, number>;
  resgatados_por_empresa: Record<string, number>;
  registros: RegistroIndicacaoSaas[];
}


export interface ResumoIndicacoesEmpresa {
  codigo: string;
  creditosDisponiveis: number;
  creditosResgatados: number;
  totalIndicados: number;
  indicadosAtivos: number;
  indicadosPendentes: number;
}


export const DEFAULT_LEDGER_INDICACOES: LedgerIndicacoesSaas = {
  codigos_por_empresa: {},
  creditos_por_empresa: {},
  resgatados_por_empresa: {},
  registros: []
};


export function gerarCodigoIndicacaoEmpresa(empresaId: string): string {
  const clean = String(empresaId || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!clean) return 'MK-000000';
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `MK-${hex}`;
}


export function obterModoCobrancaEmpresa(
  empresaId?: string,
  cfg?: ConfigMasterSaas | null
): 'POR_MOVIMENTACAO' | 'FIXO_POR_PLANO' {
  if (empresaId && cfg?.modalidades_por_empresa?.[empresaId]) {
    return cfg.modalidades_por_empresa[empresaId] === 'FIXO_POR_PLANO'
      ? 'FIXO_POR_PLANO'
      : 'POR_MOVIMENTACAO';
  }
  return cfg?.modo_cobranca === 'FIXO_POR_PLANO' ? 'FIXO_POR_PLANO' : 'POR_MOVIMENTACAO';
}


export function calcularFaixaMovimentacao(
  movimentacaoMes: number,
  cfg?: ConfigMasterSaas | null,
  empresaId?: string
): {
  modo: 'POR_MOVIMENTACAO' | 'FIXO_POR_PLANO';
  faixaNumero: 1 | 2 | 3;
  faixaLabel: string;
  limiteLabel: string;
  valorMensal: number;
} {
  const f1Lim = Number(cfg?.faixa1_limite) > 0 ? Number(cfg?.faixa1_limite) : 15000;
  const f1Val = Number(cfg?.faixa1_valor) > 0 ? Number(cfg?.faixa1_valor) : 120;
  const f2Lim = Number(cfg?.faixa2_limite) > f1Lim ? Number(cfg?.faixa2_limite) : 40000;
  const f2Val = Number(cfg?.faixa2_valor) > 0 ? Number(cfg?.faixa2_valor) : 200;
  const f3Val = Number(cfg?.faixa3_valor) > 0 ? Number(cfg?.faixa3_valor) : 300;
  const modo = obterModoCobrancaEmpresa(empresaId, cfg);
  const mov = Math.max(0, Number(movimentacaoMes) || 0);

  if (mov <= f1Lim) {
    return {
      modo,
      faixaNumero: 1,
      faixaLabel: 'Faixa 1 (Sistema Completo)',
      limiteLabel: `Até ${formatarMoeda(f1Lim)}/mês`,
      valorMensal: f1Val
    };
  }
  if (mov <= f2Lim) {
    return {
      modo,
      faixaNumero: 2,
      faixaLabel: 'Faixa 2 (Sistema Completo)',
      limiteLabel: `De ${formatarMoeda(f1Lim)} até ${formatarMoeda(f2Lim)}/mês`,
      valorMensal: f2Val
    };
  }
  return {
    modo,
    faixaNumero: 3,
    faixaLabel: 'Faixa 3 (Sistema Completo)',
    limiteLabel: `Acima de ${formatarMoeda(f2Lim)}/mês`,
    valorMensal: f3Val
  };
}


export async function lerLedgerIndicacoes(
  client: ReturnType<typeof getTenantSupabaseClient>
): Promise<LedgerIndicacoesSaas> {
  const raw = await lerChaveConfigSaas<Partial<LedgerIndicacoesSaas>>(
    client,
    SAAS_INDICACOES_CFG_KEY,
    SAAS_INDICACOES_LOCAL_KEY,
    DEFAULT_LEDGER_INDICACOES
  );
  return {
    codigos_por_empresa: raw?.codigos_por_empresa || {},
    creditos_por_empresa: raw?.creditos_por_empresa || {},
    resgatados_por_empresa: raw?.resgatados_por_empresa || {},
    registros: Array.isArray(raw?.registros) ? raw.registros : []
  };
}


export async function registrarIndicacaoEmpresa(
  client: ReturnType<typeof getTenantSupabaseClient>,
  indicadoEmpresaId: string,
  codigoIndicador: string
): Promise<void> {
  const codigoNorm = String(codigoIndicador || '').trim().toUpperCase();
  if (!codigoNorm || !indicadoEmpresaId) return;

  const ledger = await lerLedgerIndicacoes(client);
  let indicadorId = ledger.codigos_por_empresa[codigoNorm] || '';

  if (!indicadorId) {
    const localEmp = loadLocalDb().empresas.find(
      (e) => gerarCodigoIndicacaoEmpresa(e.id) === codigoNorm
    );
    if (localEmp) indicadorId = localEmp.id;
  }
  if (!indicadorId && client) {
    try {
      const { data } = await client.from('empresas').select('id');
      const found = (data || []).find(
        (row: { id: string }) => gerarCodigoIndicacaoEmpresa(row.id) === codigoNorm
      );
      if (found?.id) indicadorId = found.id;
    } catch (err) {
      registrarErroOperacional('dataRepository.registrarIndicacaoEmpresa', err, undefined, 'aviso');
      // ignore if RLS blocks anon select
    }
  }

  if (!indicadorId || indicadorId === indicadoEmpresaId) return;
  if (ledger.registros.some((r) => r.indicado_empresa_id === indicadoEmpresaId)) return;

  ledger.codigos_por_empresa[codigoNorm] = indicadorId;
  const codigoNovo = gerarCodigoIndicacaoEmpresa(indicadoEmpresaId);
  ledger.codigos_por_empresa[codigoNovo] = indicadoEmpresaId;
  ledger.registros.push({
    indicado_empresa_id: indicadoEmpresaId,
    indicador_empresa_id: indicadorId,
    codigo_usado: codigoNorm,
    criado_em: new Date().toISOString(),
    creditado: false
  });
  await gravarChaveConfigSaas(client, SAAS_INDICACOES_CFG_KEY, SAAS_INDICACOES_LOCAL_KEY, ledger);
}


export async function creditarIndicacaoSePrimeiroPagamento(
  client: ReturnType<typeof getTenantSupabaseClient>,
  indicadoEmpresaId: string
): Promise<{ creditado: boolean; indicadorEmpresaId?: string }> {
  if (!indicadoEmpresaId) return { creditado: false };
  const ledger = await lerLedgerIndicacoes(client);
  const reg = ledger.registros.find(
    (r) => r.indicado_empresa_id === indicadoEmpresaId && !r.creditado
  );
  if (!reg) return { creditado: false };

  reg.creditado = true;
  reg.creditado_em = new Date().toISOString();
  ledger.creditos_por_empresa[reg.indicador_empresa_id] =
    (Number(ledger.creditos_por_empresa[reg.indicador_empresa_id]) || 0) + 1;

  await gravarChaveConfigSaas(client, SAAS_INDICACOES_CFG_KEY, SAAS_INDICACOES_LOCAL_KEY, ledger);
  return { creditado: true, indicadorEmpresaId: reg.indicador_empresa_id };
}


export async function obterResumoIndicacoesEmpresa(
  sessao: SessaoAtiva
): Promise<ResumoIndicacoesEmpresa> {
  const empId = sessao.empresa.id;
  const codigo = gerarCodigoIndicacaoEmpresa(empId);
  const client = getTenantSupabaseClient(sessao);
  const ledger = await lerLedgerIndicacoes(client);

  if (ledger.codigos_por_empresa[codigo] !== empId) {
    ledger.codigos_por_empresa[codigo] = empId;
    await gravarChaveConfigSaas(client, SAAS_INDICACOES_CFG_KEY, SAAS_INDICACOES_LOCAL_KEY, ledger);
  }

  const meusRegistros = ledger.registros.filter((r) => r.indicador_empresa_id === empId);
  const indicadosAtivos = meusRegistros.filter((r) => r.creditado).length;
  return {
    codigo,
    creditosDisponiveis: Math.max(0, Number(ledger.creditos_por_empresa[empId]) || 0),
    creditosResgatados: Math.max(0, Number(ledger.resgatados_por_empresa[empId]) || 0),
    totalIndicados: meusRegistros.length,
    indicadosAtivos,
    indicadosPendentes: meusRegistros.length - indicadosAtivos
  };
}


export async function resgatarMensalidadeGratisIndicacao(
  sessao: SessaoAtiva
): Promise<{ ok: boolean; msg: string; novoValidoAte?: string }> {
  const empId = sessao.empresa.id;
  const client = getTenantSupabaseClient(sessao);
  const ledger = await lerLedgerIndicacoes(client);
  const disponiveis = Math.max(0, Number(ledger.creditos_por_empresa[empId]) || 0);

  if (disponiveis < 1) {
    return { ok: false, msg: 'Você não possui créditos de mensalidade grátis disponíveis.' };
  }

  const baseMs = Math.max(
    Date.now(),
    sessao.empresa.valido_ate ? new Date(`${sessao.empresa.valido_ate}T12:00:00`).getTime() : 0
  );
  const novoValidoAte = new Date(baseMs + 30 * 86400000).toISOString().slice(0, 10);

  ledger.creditos_por_empresa[empId] = disponiveis - 1;
  ledger.resgatados_por_empresa[empId] =
    (Number(ledger.resgatados_por_empresa[empId]) || 0) + 1;
  await gravarChaveConfigSaas(client, SAAS_INDICACOES_CFG_KEY, SAAS_INDICACOES_LOCAL_KEY, ledger);

  if (client) {
    await client
      .from('empresas')
      .update({ status_assinatura: 'ATIVO', valido_ate: novoValidoAte })
      .eq('id', empId);
  }
  const db = loadLocalDb();
  const empLocal = db.empresas.find((e) => e.id === empId);
  if (empLocal) {
    empLocal.status_assinatura = 'ATIVO';
    empLocal.valido_ate = novoValidoAte;
    saveLocalDb(db);
  }

  return {
    ok: true,
    novoValidoAte,
    msg: `Mensalidade grátis aplicada! Sua licença foi estendida até ${formatarDataBr(novoValidoAte)}.`
  };
}


export interface ContagemIndicacoesEmpresa {
  total: number;
  ativos: number;
  pendentes: number;
}

export async function obterCreditosIndicacaoMapa(
  sessao?: SessaoAtiva
): Promise<Record<string, number>> {
  if (sessao) {
    const ledger = await lerLedgerIndicacoes(getTenantSupabaseClient(sessao));
    return ledger.creditos_por_empresa || {};
  }
  const ledger = lerJsonLocalStorage<LedgerIndicacoesSaas>(
    SAAS_INDICACOES_LOCAL_KEY,
    DEFAULT_LEDGER_INDICACOES
  );
  return ledger.creditos_por_empresa || {};
}

export async function obterContagemIndicacoesMapa(
  sessao?: SessaoAtiva
): Promise<Record<string, ContagemIndicacoesEmpresa>> {
  const ledger = sessao
    ? await lerLedgerIndicacoes(getTenantSupabaseClient(sessao))
    : lerJsonLocalStorage<LedgerIndicacoesSaas>(SAAS_INDICACOES_LOCAL_KEY, DEFAULT_LEDGER_INDICACOES);
  const mapa: Record<string, ContagemIndicacoesEmpresa> = {};
  for (const reg of ledger.registros || []) {
    const indId = String(reg.indicador_empresa_id || '').trim();
    if (!indId) continue;
    if (!mapa[indId]) mapa[indId] = { total: 0, ativos: 0, pendentes: 0 };
    mapa[indId].total += 1;
    if (reg.creditado) mapa[indId].ativos += 1;
    else mapa[indId].pendentes += 1;
  }
  return mapa;
}

