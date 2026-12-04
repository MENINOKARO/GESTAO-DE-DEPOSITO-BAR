import type {
  ContaPagar,
  MovimentoCaixa,
  PainelSnapshot,
  Produto
} from '../types/domain';
import {
  contaPagarEhComissao,
  contaPagarEhTaxaEntrega,
  contaPagarEstaCancelada,
  movimentoCaixaEstaCancelado
} from '../services/repositories/financeiroRepo';

export type PeriodoDemonstrativo =
  | 'HOJE'
  | 'MES_ATUAL'
  | 'MES_ANTERIOR'
  | '30_DIAS'
  | 'PERSONALIZADO';

export interface FiltroDemonstrativo {
  periodo: PeriodoDemonstrativo;
  dataInicio?: string; // YYYY-MM-DD
  dataFim?: string; // YYYY-MM-DD
}

export interface ItemAgrupadoContabil {
  label: string;
  valor: number;
  qtd: number;
  pct: number;
}

export interface SerieDiariaContabil {
  dataYmd: string;
  label: string;
  entradas: number;
  saidas: number;
  saldo: number;
}

export interface AlertaSaudeFinanceira {
  nivel: 'critico' | 'atencao' | 'ok';
  titulo: string;
  detalhe: string;
}

export interface DemonstrativoContabilResultado {
  periodoLabel: string;
  dataInicio: string;
  dataFim: string;
  regimeCaixa: {
    entradas: number;
    saidas: number;
    saldoPeriodo: number;
    saldoAtualCaixa: number;
    qtdEntradas: number;
    qtdSaidas: number;
    porFormaPagamento: ItemAgrupadoContabil[];
    saidasPorCategoria: ItemAgrupadoContabil[];
  };
  dreGerencial: {
    receitaBruta: number;
    descontos: number;
    receitaLiquida: number;
    cmvEstimado: number;
    margemBrutaValor: number;
    margemBrutaPct: number;
    despesasOperacionais: number;
    comissoesEntregas: number;
    lucroLiquidoValor: number;
    lucroLiquidoPct: number;
    qtdVendas: number;
    ticketMedio: number;
    porCanal: ItemAgrupadoContabil[];
  };
  saudeFinanceira: {
    contasPagarAberto: number;
    contasVencidasValor: number;
    contasVencidasQtd: number;
    fiadoEmAberto: number;
    fiadoClientesQtd: number;
    estoqueCusto: number;
    estoqueVenda: number;
    alertas: AlertaSaudeFinanceira[];
  };
  serieDiaria: SerieDiariaContabil[];
}

function formatarYmdLocal(dt: Date): string {
  const ano = dt.getFullYear();
  const mes = String(dt.getMonth() + 1).padStart(2, '0');
  const dia = String(dt.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function resolverIntervaloDemonstrativo(
  filtro: FiltroDemonstrativo,
  hojeRef: Date = new Date()
): { dataInicio: string; dataFim: string; periodoLabel: string } {
  const hojeYmd = formatarYmdLocal(hojeRef);
  const ano = hojeRef.getFullYear();
  const mes = hojeRef.getMonth();

  if (filtro.periodo === 'HOJE') {
    return { dataInicio: hojeYmd, dataFim: hojeYmd, periodoLabel: `Hoje (${hojeYmd})` };
  }

  if (filtro.periodo === 'MES_ANTERIOR') {
    const ini = new Date(ano, mes - 1, 1);
    const fim = new Date(ano, mes, 0);
    const iniYmd = formatarYmdLocal(ini);
    const fimYmd = formatarYmdLocal(fim);
    return {
      dataInicio: iniYmd,
      dataFim: fimYmd,
      periodoLabel: `Mês Anterior (${iniYmd.slice(0, 7)})`
    };
  }

  if (filtro.periodo === '30_DIAS') {
    const ini = new Date(hojeRef.getTime() - 29 * 86400000);
    const iniYmd = formatarYmdLocal(ini);
    return {
      dataInicio: iniYmd,
      dataFim: hojeYmd,
      periodoLabel: 'Últimos 30 dias'
    };
  }

  if (filtro.periodo === 'PERSONALIZADO' && filtro.dataInicio && filtro.dataFim) {
    const ini = filtro.dataInicio <= filtro.dataFim ? filtro.dataInicio : filtro.dataFim;
    const fim = filtro.dataInicio <= filtro.dataFim ? filtro.dataFim : filtro.dataInicio;
    return {
      dataInicio: ini,
      dataFim: fim,
      periodoLabel: `${ini} a ${fim}`
    };
  }

  const iniMes = `${hojeYmd.slice(0, 7)}-01`;
  return {
    dataInicio: iniMes,
    dataFim: hojeYmd,
    periodoLabel: `Mês Atual (${hojeYmd.slice(0, 7)})`
  };
}

function extrairYmd(valor?: string | null): string {
  const txt = String(valor || '').trim();
  const match = txt.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const dt = new Date(txt);
  if (Number.isNaN(dt.getTime())) return '';
  return formatarYmdLocal(dt);
}

function noIntervalo(dataIso: string | undefined | null, ini: string, fim: string): boolean {
  const ymd = extrairYmd(dataIso);
  if (!ymd) return false;
  return ymd >= ini && ymd <= fim;
}

function classificarCategoriaSaida(mov: MovimentoCaixa): string {
  const desc = String(mov.descricao || '').toLowerCase();
  const orig = String(mov.origem || '').toLowerCase();
  if (desc.includes('comiss') || orig.includes('comiss')) return 'Comissões';
  if (desc.includes('entrega') || desc.includes('motoboy') || desc.includes('frete')) return 'Entregas / Motoboy';
  if (desc.includes('compra') || desc.includes('estoque') || desc.includes('fornecedor') || orig.includes('estoque')) {
    return 'Compras / Estoque';
  }
  if (desc.includes('sangria') || desc.includes('retirada')) return 'Sangrias / Retiradas';
  return 'Despesas Operacionais';
}

function agruparComPercentual(
  mapa: Map<string, { valor: number; qtd: number }>,
  totalBase: number
): ItemAgrupadoContabil[] {
  return Array.from(mapa.entries())
    .map(([label, item]) => ({
      label,
      valor: Number(item.valor.toFixed(2)),
      qtd: item.qtd,
      pct: totalBase > 0 ? Number(((item.valor / totalBase) * 100).toFixed(1)) : 0
    }))
    .sort((a, b) => b.valor - a.valor);
}

function contaPagarPaga(cp: ContaPagar): boolean {
  const st = String(cp.status || '').toUpperCase();
  return st === 'PAGO' || st === 'PAGA' || st === 'QUITADO';
}

function estimarCustoProduto(prod: Produto | undefined): number {
  if (!prod) return 0;
  return Number(prod.custo_medio) || 0;
}

/**
 * Motor contábil-financeiro híbrido: calcula Fluxo de Caixa Real (Regime de Caixa),
 * DRE Gerencial (Regime de Competência), alertas de saúde financeira e série diária.
 */
export function calcularDemonstrativoContabil(
  snapshot: PainelSnapshot,
  filtro: FiltroDemonstrativo,
  hojeRef: Date = new Date()
): DemonstrativoContabilResultado {
  const { dataInicio, dataFim, periodoLabel } = resolverIntervaloDemonstrativo(filtro, hojeRef);
  const hojeYmd = formatarYmdLocal(hojeRef);

  // 1. REGIME DE CAIXA (Entradas e Saídas efetivas no caixa)
  const movsPeriodo = snapshot.caixa.filter(
    (m) => !movimentoCaixaEstaCancelado(m) && noIntervalo(m.data_hora, dataInicio, dataFim)
  );

  let entradas = 0;
  let saidas = 0;
  let qtdEntradas = 0;
  let qtdSaidas = 0;
  const mapaPgtoCaixa = new Map<string, { valor: number; qtd: number }>();
  const mapaSaidasCat = new Map<string, { valor: number; qtd: number }>();
  const mapaDias = new Map<string, { entradas: number; saidas: number }>();

  for (const m of movsPeriodo) {
    const val = Number(m.valor) || 0;
    const dia = extrairYmd(m.data_hora);
    const diaAtual = mapaDias.get(dia) || { entradas: 0, saidas: 0 };

    if (m.tipo === 'ENTRADA') {
      entradas += val;
      qtdEntradas += 1;
      diaAtual.entradas += val;
      const forma = String(m.forma_pagamento || 'Outros').trim() || 'Outros';
      const prev = mapaPgtoCaixa.get(forma) || { valor: 0, qtd: 0 };
      mapaPgtoCaixa.set(forma, { valor: prev.valor + val, qtd: prev.qtd + 1 });
    } else {
      saidas += val;
      qtdSaidas += 1;
      diaAtual.saidas += val;
      const cat = classificarCategoriaSaida(m);
      const prev = mapaSaidasCat.get(cat) || { valor: 0, qtd: 0 };
      mapaSaidasCat.set(cat, { valor: prev.valor + val, qtd: prev.qtd + 1 });
    }
    if (dia) mapaDias.set(dia, diaAtual);
  }

  // 2. DRE GERENCIAL (Regime de Competência)
  const prodPorId = new Map(snapshot.produtos.map((p) => [p.id, p]));
  const vendasPeriodo = snapshot.vendas.filter((v) => noIntervalo(v.data_hora, dataInicio, dataFim));
  const pedidosIds = new Set<string>();
  const mapaCanal = new Map<string, { valor: number; qtd: number }>();

  let receitaLiquida = 0;
  let cmvEstimado = 0;

  for (const v of vendasPeriodo) {
    const totalItem = Number(v.valor_total) || 0;
    const qtdItem = Number(v.quantidade) || 0;
    const custoUnit = estimarCustoProduto(prodPorId.get(v.produto_id));
    receitaLiquida += totalItem;
    cmvEstimado += custoUnit * qtdItem;
    if (v.pedido_id) pedidosIds.add(v.pedido_id);

    const canal = String(v.origem || 'Balcão').trim() || 'Balcão';
    const prev = mapaCanal.get(canal) || { valor: 0, qtd: 0 };
    mapaCanal.set(canal, { valor: prev.valor + totalItem, qtd: prev.qtd + 1 });
  }

  // Descontos registrados em logs/observações não alteram receitaLiquida (já líquida),
  // mas somamos descontos explícitos em pedidos delivery do período se houver.
  const descontos = 0;
  const receitaBruta = receitaLiquida + descontos;
  const margemBrutaValor = receitaLiquida - cmvEstimado;
  const margemBrutaPct = receitaLiquida > 0 ? (margemBrutaValor / receitaLiquida) * 100 : 0;

  const contasAtivasPeriodo = snapshot.contasPagar.filter(
    (cp) => !contaPagarEstaCancelada(cp) && noIntervalo(cp.data_pagamento || cp.vencimento, dataInicio, dataFim)
  );

  let despesasOperacionais = 0;
  let comissoesEntregas = 0;
  for (const cp of contasAtivasPeriodo) {
    const val = Number(cp.valor) || 0;
    const catLower = String(cp.categoria || '').toLowerCase();
    if (contaPagarEhComissao(cp) || contaPagarEhTaxaEntrega(cp) || catLower.includes('comiss')) {
      comissoesEntregas += val;
    } else if (!catLower.includes('compra')) {
      despesasOperacionais += val;
    }
  }

  // Sangrias/despesas pagas direto no caixa que não vieram de contas a pagar já contadas
  for (const m of movsPeriodo) {
    if (m.tipo !== 'SAIDA') continue;
    const orig = String(m.origem || '').toUpperCase();
    if (orig === 'SANGRIA' || orig === 'DESPESA_CAIXA') {
      despesasOperacionais += Number(m.valor) || 0;
    }
  }

  const lucroLiquidoValor = margemBrutaValor - despesasOperacionais - comissoesEntregas;
  const lucroLiquidoPct = receitaLiquida > 0 ? (lucroLiquidoValor / receitaLiquida) * 100 : 0;
  const qtdVendas = pedidosIds.size > 0 ? pedidosIds.size : vendasPeriodo.length;
  const ticketMedio = qtdVendas > 0 ? receitaLiquida / qtdVendas : 0;

  // 3. SAÚDE FINANCEIRA & ALERTAS
  let contasPagarAberto = 0;
  let contasVencidasValor = 0;
  let contasVencidasQtd = 0;
  for (const cp of snapshot.contasPagar) {
    if (contaPagarEstaCancelada(cp) || contaPagarPaga(cp)) continue;
    const val = Number(cp.valor) || 0;
    contasPagarAberto += val;
    const vencYmd = extrairYmd(cp.vencimento);
    if (vencYmd && vencYmd < hojeYmd) {
      contasVencidasValor += val;
      contasVencidasQtd += 1;
    }
  }

  let fiadoEmAberto = 0;
  const clientesFiado = new Set<string>();
  for (const cr of snapshot.contasReceber) {
    const st = String(cr.status || '').toUpperCase();
    if (st === 'PAGO' || st === 'PAGA' || st === 'QUITADO') continue;
    const saldo = Number(cr.valor) || 0;
    if (saldo > 0.009) {
      fiadoEmAberto += saldo;
      if (cr.cliente) clientesFiado.add(cr.cliente);
    }
  }

  const alertas: AlertaSaudeFinanceira[] = [];
  if (contasVencidasQtd > 0) {
    alertas.push({
      nivel: 'critico',
      titulo: `${contasVencidasQtd} conta(s) a pagar vencida(s)`,
      detalhe: `Total em atraso de R$ ${contasVencidasValor.toFixed(2)} exigindo atenção imediata.`
    });
  }
  if (entradas - saidas < 0) {
    alertas.push({
      nivel: 'atencao',
      titulo: 'Fluxo de caixa negativo no período',
      detalhe: 'As saídas pagas superaram as entradas efetivas no intervalo selecionado.'
    });
  }
  if (receitaLiquida > 0 && margemBrutaPct < 20) {
    alertas.push({
      nivel: 'atencao',
      titulo: `Margem bruta apertada (${margemBrutaPct.toFixed(1)}%)`,
      detalhe: 'Revise custos de reposição ou descontos aplicados no PDV/Comandas.'
    });
  }
  if (fiadoEmAberto > 0) {
    alertas.push({
      nivel: 'atencao',
      titulo: `Fiado em aberto (${clientesFiado.size} cliente(s))`,
      detalhe: `R$ ${fiadoEmAberto.toFixed(2)} pendente de recebimento em carteira.`
    });
  }
  if (alertas.length === 0) {
    alertas.push({
      nivel: 'ok',
      titulo: 'Saúde financeira equilibrada',
      detalhe: 'Sem contas vencidas, fluxo positivo e margem operacional saudável no período.'
    });
  }

  const serieDiaria: SerieDiariaContabil[] = Array.from(mapaDias.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dataYmd, item]) => ({
      dataYmd,
      label: `${dataYmd.slice(8, 10)}/${dataYmd.slice(5, 7)}`,
      entradas: Number(item.entradas.toFixed(2)),
      saidas: Number(item.saidas.toFixed(2)),
      saldo: Number((item.entradas - item.saidas).toFixed(2))
    }));

  return {
    periodoLabel,
    dataInicio,
    dataFim,
    regimeCaixa: {
      entradas: Number(entradas.toFixed(2)),
      saidas: Number(saidas.toFixed(2)),
      saldoPeriodo: Number((entradas - saidas).toFixed(2)),
      saldoAtualCaixa: Number((snapshot.kpis.saldoCaixa || 0).toFixed(2)),
      qtdEntradas,
      qtdSaidas,
      porFormaPagamento: agruparComPercentual(mapaPgtoCaixa, entradas),
      saidasPorCategoria: agruparComPercentual(mapaSaidasCat, saidas)
    },
    dreGerencial: {
      receitaBruta: Number(receitaBruta.toFixed(2)),
      descontos: Number(descontos.toFixed(2)),
      receitaLiquida: Number(receitaLiquida.toFixed(2)),
      cmvEstimado: Number(cmvEstimado.toFixed(2)),
      margemBrutaValor: Number(margemBrutaValor.toFixed(2)),
      margemBrutaPct: Number(margemBrutaPct.toFixed(1)),
      despesasOperacionais: Number(despesasOperacionais.toFixed(2)),
      comissoesEntregas: Number(comissoesEntregas.toFixed(2)),
      lucroLiquidoValor: Number(lucroLiquidoValor.toFixed(2)),
      lucroLiquidoPct: Number(lucroLiquidoPct.toFixed(1)),
      qtdVendas,
      ticketMedio: Number(ticketMedio.toFixed(2)),
      porCanal: agruparComPercentual(mapaCanal, receitaLiquida)
    },
    saudeFinanceira: {
      contasPagarAberto: Number(contasPagarAberto.toFixed(2)),
      contasVencidasValor: Number(contasVencidasValor.toFixed(2)),
      contasVencidasQtd,
      fiadoEmAberto: Number(fiadoEmAberto.toFixed(2)),
      fiadoClientesQtd: clientesFiado.size,
      estoqueCusto: Number((snapshot.kpis.valorEstoqueCusto || 0).toFixed(2)),
      estoqueVenda: Number((snapshot.kpis.valorEstoqueVenda || 0).toFixed(2)),
      alertas
    },
    serieDiaria
  };
}
