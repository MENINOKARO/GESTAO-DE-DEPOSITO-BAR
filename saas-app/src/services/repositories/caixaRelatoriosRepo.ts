import type {
  ConferenciaCaixaPrevia,
  Empresa,
  FechamentoFiscalPrevia,
  FiltroRelatorio,
  PainelSnapshot,
  RelatorioGerado,
  SessaoAtiva
} from '../../types/domain';
import {
  formatarDataBr,
  formatarDataHoraBr,
  formatarMoeda,
  gerarId,
  obterSubpastaMesAtual,
  obterSubpastaMesDeYmd
} from '../../utils/formatters';
import { enviarMensagemTelegram } from '../telegramService';
import {
  loadLocalDb,
  saveLocalDb,
  appendLocalLog
} from './localDbSeed';
import {
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  gerarProtocoloConferencia,
  normalizarNomeClienteChave
} from './sharedRepoHelpers';
import {
  extrairResumoCompra,
  obterTextoPendenciaNfTelegram
} from './estoqueRepo';
import {
  contaPagarEstaCancelada,
  contaPagarEhTaxaEntrega,
  movimentoCaixaEstaCancelado
} from './financeiroRepo';

export function calcularPreviaConferenciaCaixa(snapshot: PainelSnapshot): ConferenciaCaixaPrevia {
  const hojeYmd = new Date().toISOString().slice(0, 10);
  const ultimaConf = snapshot.logs
    .filter((l) => l.acao === 'CONFERENCIA_CAIXA' && l.data_hora)
    .sort((a, b) => new Date(b.data_hora).getTime() - new Date(a.data_hora).getTime())[0];
  const corteConfMs = ultimaConf ? new Date(ultimaConf.data_hora).getTime() : 0;

  const movsHoje = snapshot.caixa.filter((c) => {
    if (movimentoCaixaEstaCancelado(c)) return false;
    const dtStr = String(c.data_hora || '');
    if (!dtStr.startsWith(hojeYmd)) return false;
    if (corteConfMs > 0) {
      const dtMs = new Date(dtStr).getTime();
      if (!Number.isNaN(dtMs) && dtMs <= corteConfMs) return false;
    }
    return true;
  });

  let entradasHoje = 0;
  let saidasHoje = 0;
  let entradasDinheiroHoje = 0;
  let saidasDinheiroHoje = 0;
  const porForma: Record<string, { valor: number; qtd: number }> = {};

  for (const m of movsHoje) {
    const val = Number(m.valor) || 0;
    const forma = m.forma_pagamento || 'Outros';
    const ehDinheiro = forma.toUpperCase().includes('DINHEIRO');
    if (m.tipo === 'ENTRADA') {
      entradasHoje += val;
      if (ehDinheiro) entradasDinheiroHoje += val;
      if (!porForma[forma]) porForma[forma] = { valor: 0, qtd: 0 };
      porForma[forma].valor = Number((porForma[forma].valor + val).toFixed(2));
      porForma[forma].qtd += 1;
    } else {
      saidasHoje += val;
      if (ehDinheiro) saidasDinheiroHoje += val;
    }
  }

  return {
    entradasHoje: Number(entradasHoje.toFixed(2)),
    saidasHoje: Number(saidasHoje.toFixed(2)),
    saldoSistema: Number((entradasHoje - saidasHoje).toFixed(2)),
    entradasDinheiroHoje: Number(entradasDinheiroHoje.toFixed(2)),
    saidasDinheiroHoje: Number(saidasDinheiroHoje.toFixed(2)),
    saldoDinheiroGaveta: Number((entradasDinheiroHoje - saidasDinheiroHoje).toFixed(2)),
    qtdMovimentos: movsHoje.length,
    porFormaPagamento: Object.entries(porForma)
      .map(([forma, info]) => ({ forma, valor: info.valor, qtd: info.qtd }))
      .sort((a, b) => b.valor - a.valor),
    movimentosHoje: movsHoje
  };
}


export async function registrarConferenciaCaixa(
  sessao: SessaoAtiva,
  saldoFisicoContado: number,
  previa: ConferenciaCaixaPrevia,
  observacao: string,
  empresa?: Empresa,
  modoComparacao: 'DINHEIRO_GAVETA' | 'GERAL' = 'DINHEIRO_GAVETA'
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const baseEsperada =
    modoComparacao === 'DINHEIRO_GAVETA' ? previa.saldoDinheiroGaveta : previa.saldoSistema;
  const dif = Number((saldoFisicoContado - baseEsperada).toFixed(2));
  const resumoFormas = previa.porFormaPagamento
    .map((f) => `${f.forma}: ${formatarMoeda(f.valor)} (${f.qtd}x)`)
    .join(', ');
  const detalhe =
    `Entradas: ${formatarMoeda(previa.entradasHoje)} | Saídas: ${formatarMoeda(previa.saidasHoje)} | ` +
    `Total Dia: ${formatarMoeda(previa.saldoSistema)} (${resumoFormas || 'sem entradas'}) | ` +
    `Esperado (${modoComparacao === 'DINHEIRO_GAVETA' ? 'Dinheiro Gaveta' : 'Geral'}): ${formatarMoeda(baseEsperada)} | ` +
    `Contado: ${formatarMoeda(saldoFisicoContado)} | Diferença: ${formatarMoeda(dif)}` +
    (observacao ? ` | Obs: ${observacao}` : '');
  const empAlvo = empresa || sessao.empresa;

  const clientConf = getTenantSupabaseClient(sessao);
  if (clientConf) {
    const { error } = await clientConf.from('auditoria_logs').insert({
        id: gerarProtocoloConferencia(),
        empresa_id: empId,
        usuario: sessao.usuario.username,
        acao: 'CONFERENCIA_CAIXA',
        detalhes: detalhe,
        canal: 'WEB'
      });
      if (error) return { ok: false, msg: error.message };
      if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
        const eletronicos = previa.porFormaPagamento
          .filter((f) => !f.forma.toUpperCase().includes('DINHEIRO'))
          .map((f) => `${f.forma}: ${formatarMoeda(f.valor)}`)
          .join(' | ');
        void enviarMensagemTelegram(
          empAlvo,
          `🧮 <b>Conferência de Caixa (Turno/Gaveta) — ${empAlvo.nome}</b>\n` +
            `Operador: <b>${sessao.usuario.nome}</b>\n` +
            `Dinheiro Entradas: ${formatarMoeda(previa.entradasDinheiroHoje)} | Saídas Dinheiro: ${formatarMoeda(previa.saidasDinheiroHoje)}\n` +
            `Saldo Esperado (${modoComparacao === 'DINHEIRO_GAVETA' ? 'Gaveta Dinheiro' : 'Geral'}): <b>${formatarMoeda(baseEsperada)}</b>\n` +
            `Contado na Gaveta: <b>${formatarMoeda(saldoFisicoContado)}</b>\n` +
            `Diferença: <b>${formatarMoeda(dif)}</b>` +
            (eletronicos ? `\n💳 Receb. Eletrônicos Turno: ${eletronicos}` : '') +
            (observacao ? `\nObs: ${observacao}` : '')
        );
      }
      notificarPlanilhaPosMutacao(sessao);
      return { ok: true, msg: `Conferência de caixa registrada! (${detalhe})` };
  }

  const db = loadLocalDb();
  appendLocalLog(db, empId, sessao.usuario.username, 'CONFERENCIA_CAIXA', detalhe);
  saveLocalDb(db);
  if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
    void enviarMensagemTelegram(
      empAlvo,
      `🧮 <b>Conferência de Caixa — ${empAlvo.nome}</b>\n` +
        `Operador: <b>${sessao.usuario.nome}</b>\n` +
        `Saldo Sistema: ${formatarMoeda(previa.saldoSistema)} | Contado: <b>${formatarMoeda(saldoFisicoContado)}</b>\n` +
        `Diferença: <b>${formatarMoeda(dif)}</b>`
    );
  }
  return { ok: true, msg: `Conferência registrada com sucesso! Diferença: ${formatarMoeda(dif)}` };
}


export function calcularPreviaFechamentoFiscal(
  snapshot: PainelSnapshot,
  responsavel: string
): FechamentoFiscalPrevia {
  const mesYm = new Date().toISOString().slice(0, 7);
  const ultimoFiscLog = snapshot.logs
    .filter((l) => l.acao === 'FECHAMENTO_FISCAL' && l.data_hora)
    .sort((a, b) => new Date(b.data_hora).getTime() - new Date(a.data_hora).getTime())[0];
  const corteFiscIso = ultimoFiscLog?.data_hora || snapshot.ultimoFechamentoFiscal || '';
  const corteFiscMs = corteFiscIso ? new Date(corteFiscIso).getTime() : 0;

  const movsPeriodo = snapshot.caixa.filter((c) => {
    if (movimentoCaixaEstaCancelado(c)) return false;
    const dtStr = String(c.data_hora || '');
    if (corteFiscMs > 0) {
      const dtMs = new Date(dtStr).getTime();
      return !Number.isNaN(dtMs) && dtMs > corteFiscMs;
    }
    return dtStr.startsWith(mesYm);
  });

  const entradas = Number(
    movsPeriodo.filter((m) => m.tipo === 'ENTRADA').reduce((a, m) => a + (Number(m.valor) || 0), 0).toFixed(2)
  );
  const saidas = Number(
    movsPeriodo.filter((m) => m.tipo === 'SAIDA').reduce((a, m) => a + (Number(m.valor) || 0), 0).toFixed(2)
  );

  return {
    periodoReferencia: obterSubpastaMesAtual(),
    entradas,
    saidas,
    saldo: Number((entradas - saidas).toFixed(2)),
    qtdMovimentos: movsPeriodo.length,
    responsavel
  };
}


export async function registrarFechamentoFiscal(
  sessao: SessaoAtiva,
  previa: FechamentoFiscalPrevia,
  empresa?: Empresa
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const detalhe = `Fechamento ${previa.periodoReferencia} | Entradas: ${formatarMoeda(previa.entradas)} | Saídas: ${formatarMoeda(previa.saidas)} | Saldo: ${formatarMoeda(previa.saldo)}`;
  const empAlvo = empresa || sessao.empresa;

  const clientConf = getTenantSupabaseClient(sessao);
  if (clientConf) {
    const { error } = await clientConf.from('auditoria_logs').insert({
        id: gerarId('FISC'),
        empresa_id: empId,
        usuario: sessao.usuario.username,
        acao: 'FECHAMENTO_FISCAL',
        detalhes: detalhe,
        canal: 'WEB'
      });
      if (error) return { ok: false, msg: error.message };
      if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
        const avisoNf = await obterTextoPendenciaNfTelegram(clientConf, empId);
        void enviarMensagemTelegram(
          empAlvo,
          `📑 <b>Fechamento Fiscal — ${empAlvo.nome}</b>\n` +
            `Período: <b>${previa.periodoReferencia}</b>\n` +
            `Responsável: ${previa.responsavel}\n` +
            `Entradas: ${formatarMoeda(previa.entradas)} | Saídas: ${formatarMoeda(previa.saidas)}\n` +
            `Resultado: <b>${formatarMoeda(previa.saldo)}</b>` +
            avisoNf
        );
      }
      notificarPlanilhaPosMutacao(sessao);
      return { ok: true, msg: `Fechamento fiscal de ${previa.periodoReferencia} consolidado!` };
  }

  const db = loadLocalDb();
  appendLocalLog(db, empId, sessao.usuario.username, 'FECHAMENTO_FISCAL', detalhe);
  saveLocalDb(db);
  if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
    void enviarMensagemTelegram(
      empAlvo,
      `📑 <b>Fechamento Fiscal — ${empAlvo.nome}</b>\n` +
        `Período: <b>${previa.periodoReferencia}</b>\n` +
        `Resultado: <b>${formatarMoeda(previa.saldo)}</b>`
    );
  }
  return { ok: true, msg: `Fechamento fiscal consolidado com sucesso!` };
}

// ====================================================================
// 11. CLIENTES, AÇÕES AVANÇADAS DE COMANDA & EDIÇÃO DE EQUIPE
// ====================================================================


export function dentroDoFiltro(isoData: string, filtro: FiltroRelatorio): boolean {
  const ymd = String(isoData || '').slice(0, 10);
  if (!ymd) return false;

  if (filtro.modo === 'MES') {
    return ymd.startsWith(filtro.mesReferencia);
  }
  if (filtro.modo === 'DATA_A_DATA') {
    const ini = filtro.dataInicio || '0000-01-01';
    const fim = filtro.dataFim || '9999-12-31';
    return ymd >= ini && ymd <= fim;
  }

  // MODO PERIODO
  const hoje = new Date();
  const hojeStr = hoje.toISOString().slice(0, 10);
  if (filtro.periodoRapido === 'HOJE') return ymd === hojeStr;
  if (filtro.periodoRapido === 'MES_ATUAL') return ymd.startsWith(hojeStr.slice(0, 7));

  const dias = filtro.periodoRapido === '7_DIAS' ? 7 : 30;
  const limite = new Date(hoje.getTime() - dias * 86400000).toISOString().slice(0, 10);
  return ymd >= limite && ymd <= hojeStr;
}


export function descreverFiltroPeriodo(filtro: FiltroRelatorio): { label: string; subpastaMes: string } {
  if (filtro.modo === 'MES') {
    const sub = obterSubpastaMesDeYmd(filtro.mesReferencia);
    return { label: `Mês: ${sub}`, subpastaMes: sub };
  }
  if (filtro.modo === 'DATA_A_DATA') {
    return {
      label: `De ${formatarDataBr(filtro.dataInicio)} até ${formatarDataBr(filtro.dataFim)}`,
      subpastaMes: obterSubpastaMesDeYmd(filtro.dataInicio?.slice(0, 7))
    };
  }
  const mapa: Record<FiltroRelatorio['periodoRapido'], string> = {
    HOJE: 'Hoje',
    '7_DIAS': 'Últimos 7 dias',
    '30_DIAS': 'Últimos 30 dias',
    MES_ATUAL: 'Mês Atual'
  };
  return { label: `Período: ${mapa[filtro.periodoRapido]}`, subpastaMes: obterSubpastaMesAtual() };
}


export function gerarRelatorioFiltrado(
  snapshot: PainelSnapshot,
  filtro: FiltroRelatorio
): RelatorioGerado {
  const { label: periodoLabel, subpastaMes } = descreverFiltroPeriodo(filtro);
  const stamp = new Date().toISOString().slice(0, 10);

  if (filtro.categoria === 'Estoque') {
    const prods = snapshot.produtos;
    const totalUnidades = prods.reduce((acc, p) => acc + (Number(p.estoque_atual) || 0), 0);
    const baixo = prods.filter((p) => p.estoque_atual <= p.estoque_minimo).length;
    return {
      titulo: 'Relatório Analítico de Estoque & Valores',
      categoria: 'Estoque',
      periodoLabel,
      subpastaMes,
      nomeArquivoPdf: `Relatorio_Estoque_${stamp}.pdf`,
      resumo: [
        { label: 'Itens Cadastrados', valor: String(prods.length) },
        { label: 'Unidades Físicas', valor: String(totalUnidades) },
        { label: 'Valor em Venda', valor: formatarMoeda(snapshot.kpis.valorEstoqueVenda) },
        { label: 'Abaixo do Mínimo', valor: String(baixo) }
      ],
      colunas: ['Produto', 'Categoria', 'Qtd Atual', 'Mínimo', 'Custo Un.', 'Venda Un.', 'Total Venda', 'Status'],
      linhas: prods.map((p) => [
        p.nome,
        p.categoria,
        String(p.estoque_atual),
        String(p.estoque_minimo),
        formatarMoeda(p.custo_medio),
        formatarMoeda(p.preco_venda),
        formatarMoeda(p.estoque_atual * p.preco_venda),
        p.estoque_atual <= 0 ? 'ZERADO' : p.estoque_atual <= p.estoque_minimo ? 'BAIXO' : 'OK'
      ])
    };
  }

  if (filtro.categoria === 'Compras') {
    const comprasEstoque = (snapshot.compras || []).filter((c) => dentroDoFiltro(c.data_hora, filtro));
    const mapaContasPorId = new Map(snapshot.contasPagar.map((cp) => [cp.id, cp]));
    const idsCompras = new Set<string>();
    const totaisPorCompra = new Map<string, { fornecedor: string; ymd: string; total: number }>();

    const registrosCompras = comprasEstoque.map((c) => {
      const { idCompra, forma, temNf } = extrairResumoCompra(c);
      idsCompras.add(idCompra);
      const valor = Number(c.valor_total) || 0;
      const grp = totaisPorCompra.get(idCompra);
      if (!grp) {
        totaisPorCompra.set(idCompra, {
          fornecedor: normalizarNomeClienteChave(c.fornecedor),
          ymd: String(c.data_hora || '').slice(0, 10),
          total: valor
        });
      } else {
        grp.total = Number((grp.total + valor).toFixed(2));
      }

      const cpRel = mapaContasPorId.get(idCompra);
      const status = cpRel
        ? contaPagarEstaCancelada(cpRel)
          ? 'CANCELADO'
          : cpRel.status
        : 'PAGO';
      return {
        descricao: `${c.produto_nome} (${c.quantidade}x ${formatarMoeda(c.custo_unitario)})`,
        fornecedor: c.fornecedor || '--',
        categoria: `Compra (${forma})${temNf ? '' : ' • Sem NF'}`,
        dataBr: formatarDataBr(c.data_hora),
        valor,
        status
      };
    });

    const fpsCompras = new Set(
      Array.from(totaisPorCompra.values()).map((g) => `${g.ymd}|${g.fornecedor}|${g.total.toFixed(2)}`)
    );

    const contasAvulsas = snapshot.contasPagar
      .filter((cp) => {
        if (idsCompras.has(cp.id) || contaPagarEhTaxaEntrega(cp)) return false;
        if (!dentroDoFiltro(cp.vencimento, filtro)) return false;
        const fpCp = `${String(cp.vencimento || '').slice(0, 10)}|${normalizarNomeClienteChave(cp.fornecedor || cp.descricao)}|${(Number(cp.valor) || 0).toFixed(2)}`;
        return !fpsCompras.has(fpCp);
      })
      .map((cp) => ({
        descricao: cp.descricao,
        fornecedor: cp.fornecedor || '--',
        categoria: cp.categoria,
        dataBr: formatarDataBr(cp.vencimento),
        valor: Number(cp.valor) || 0,
        status: contaPagarEstaCancelada(cp) ? 'CANCELADO' : cp.status
      }));

    const todosRegistros = [...registrosCompras, ...contasAvulsas];
    const registrosAtivos = todosRegistros.filter((r) => !String(r.status || '').toUpperCase().includes('CANCEL'));
    const total = registrosAtivos.reduce((acc, r) => acc + r.valor, 0);
    return {
      titulo: 'Relatório de Compras & Fornecedores',
      categoria: 'Compras',
      periodoLabel,
      subpastaMes,
      nomeArquivoPdf: `Relatorio_Compras_${stamp}.pdf`,
      resumo: [
        { label: 'Lançamentos', valor: String(todosRegistros.length) },
        { label: 'Valor Total', valor: formatarMoeda(total) },
        { label: 'Pagos', valor: String(registrosAtivos.filter((r) => r.status === 'PAGO').length) },
        { label: 'Pendentes', valor: String(registrosAtivos.filter((r) => r.status !== 'PAGO').length) }
      ],
      colunas: ['Descrição', 'Fornecedor', 'Categoria / Pgto', 'Data / Venc.', 'Valor', 'Status'],
      linhas: todosRegistros.map((r) => [
        r.descricao,
        r.fornecedor,
        r.categoria,
        r.dataBr,
        formatarMoeda(r.valor),
        r.status
      ])
    };
  }

  if (filtro.categoria === 'Auditoria_Logs') {
    const logsFiltrados = snapshot.logs.filter((lg) => dentroDoFiltro(lg.data_hora, filtro));
    return {
      titulo: 'Relatório de Auditoria & Logs do Sistema',
      categoria: 'Auditoria_Logs',
      periodoLabel,
      subpastaMes,
      nomeArquivoPdf: `Relatorio_Auditoria_Logs_${stamp}.pdf`,
      resumo: [
        { label: 'Eventos no Período', valor: String(logsFiltrados.length) },
        { label: 'Unidade', valor: snapshot.empresa.nome }
      ],
      colunas: ['Data/Hora', 'Usuário', 'Ação', 'Canal', 'Detalhes'],
      linhas: logsFiltrados.map((l) => [
        formatarDataHoraBr(l.data_hora),
        l.usuario || '--',
        l.acao,
        l.canal,
        l.detalhes
      ])
    };
  }

  // Financeiro (Padrão)
  const movs = snapshot.caixa.filter((c) => dentroDoFiltro(c.data_hora, filtro));
  const movsContabilizados = movs.filter((m) => !movimentoCaixaEstaCancelado(m));
  const entradas = movsContabilizados.filter((m) => m.tipo === 'ENTRADA').reduce((a, m) => a + m.valor, 0);
  const saidas = movsContabilizados.filter((m) => m.tipo === 'SAIDA').reduce((a, m) => a + m.valor, 0);
  const vendasFilt = snapshot.vendas.filter((v) => dentroDoFiltro(v.data_hora, filtro));

  return {
    titulo: 'Relatório Financeiro & Fluxo de Caixa',
    categoria: 'Financeiro',
    periodoLabel,
    subpastaMes,
    nomeArquivoPdf: `Relatorio_Financeiro_${stamp}.pdf`,
    resumo: [
      { label: 'Entradas', valor: formatarMoeda(entradas) },
      { label: 'Saídas', valor: formatarMoeda(saidas) },
      { label: 'Saldo Período', valor: formatarMoeda(entradas - saidas) },
      { label: 'Vendas (Qtd)', valor: String(vendasFilt.length) }
    ],
    colunas: ['Data/Hora', 'Tipo', 'Descrição', 'Forma Pgto', 'Origem', 'Valor', 'Operador'],
    linhas: movs.map((m) => [
      formatarDataHoraBr(m.data_hora),
      m.tipo,
      m.descricao,
      m.forma_pagamento,
      m.origem,
      formatarMoeda(m.valor),
      m.operador || '--'
    ])
  };
}

// ====================================================================
// 8. COMANDAS DE BALCÃO (ABRIR, ADICIONAR ITEM, RECEBER/FECHAR)
// ====================================================================

