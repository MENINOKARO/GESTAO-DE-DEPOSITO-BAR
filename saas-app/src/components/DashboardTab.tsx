import { AlertTriangle, ArrowRight, Award, CreditCard, DollarSign, Package, ShieldAlert, ShoppingBag, TrendingUp } from 'lucide-react';
import type { PainelSnapshot } from '../types/domain';
import { formatarDataHoraBr, formatarMoeda } from '../utils/formatters';

interface DashboardTabProps {
  snapshot: PainelSnapshot;
  podeVerFinanceiro: boolean;
  onIrAba: (aba: string) => void;
  onIrParaObrigacoes?: () => void;
  onAbrirModalFiscal: () => void;
}

export function DashboardTab({
  snapshot,
  podeVerFinanceiro,
  onIrAba,
  onIrParaObrigacoes,
  onAbrirModalFiscal
}: DashboardTabProps) {
  const { kpis, vendas, produtos, contasPagar, ultimoFechamentoFiscal } = snapshot;
  const criticos = produtos.filter((p) => p.estoque_atual <= p.estoque_minimo);
  const validadeProxima = produtos.filter((p) => {
    if (!p.data_validade || p.estoque_atual <= 0) return false;
    const ms = new Date(`${p.data_validade}T12:00:00`).getTime();
    if (Number.isNaN(ms)) return false;
    return Math.ceil((ms - Date.now()) / 86400000) <= 15;
  });

  const hoje = new Date();
  const hojeYmd = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const ehDataHoje = (valor?: string | null): boolean => {
    if (!valor) return false;
    const txt = String(valor).trim();
    if (txt.startsWith(hojeYmd)) return true;
    const dt = new Date(txt);
    if (Number.isNaN(dt.getTime())) return false;
    const ymdLocal = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return ymdLocal === hojeYmd;
  };
  const ultimoDiaMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  const diasRestantesMes = ultimoDiaMes - hoje.getDate();
  const isFimDeMes = diasRestantesMes <= 3;

  let diasSemFechamento = 999;
  let fechadoNesteMes = false;
  if (ultimoFechamentoFiscal) {
    const dtUlt = new Date(ultimoFechamentoFiscal);
    if (!Number.isNaN(dtUlt.getTime())) {
      diasSemFechamento = Math.floor((hoje.getTime() - dtUlt.getTime()) / 86400000);
      fechadoNesteMes =
        dtUlt.getFullYear() === hoje.getFullYear() &&
        dtUlt.getMonth() === hoje.getMonth() &&
        dtUlt.getDate() >= Math.max(1, ultimoDiaMes - 3);
    }
  }

  const pagarVencidasOuHoje = contasPagar.filter(
    (c) =>
      c.status !== 'PAGO' &&
      !String(c.status || '').toUpperCase().includes('CANCEL') &&
      String(c.vencimento || '').slice(0, 10) <= hojeYmd
  );

  // Fechamento Fiscal é mensal/competência: se já foi fechado nos últimos 5 dias ou no encerramento do mês atual, não reaparece após nova venda
  const alertaFiscalAtrasado = diasSemFechamento > 5 && (diasSemFechamento > 7 || (isFimDeMes && !fechadoNesteMes));
  const mostrarBannerFiscal =
    podeVerFinanceiro && (pagarVencidasOuHoje.length > 0 || alertaFiscalAtrasado);

  // Ranking Top 6 por quantidade (Giro Rápido — igual PainelDeposito360)
  const mapaRanking: Record<string, { nome: string; qtd: number; total: number }> = {};
  const mapaPagamentosHoje: Record<string, number> = {};
  let totalPagamentosHoje = 0;

  for (const v of vendas) {
    if (!mapaRanking[v.produto_nome]) {
      mapaRanking[v.produto_nome] = { nome: v.produto_nome, qtd: 0, total: 0 };
    }
    mapaRanking[v.produto_nome].qtd += Number(v.quantidade) || 0;
    mapaRanking[v.produto_nome].total += Number(v.valor_total) || 0;

    if (
      ehDataHoje(v.data_hora) &&
      String(v.forma_pagamento || '').toUpperCase().includes('FIADO')
    ) {
      const val = Number(v.valor_total) || 0;
      mapaPagamentosHoje['Fiado'] = (mapaPagamentosHoje['Fiado'] || 0) + val;
      totalPagamentosHoje += val;
    }
  }

  for (const cx of snapshot.caixa) {
    if (cx.tipo !== 'ENTRADA') continue;
    if (String(cx.forma_pagamento || '').toUpperCase() === 'CANCELADO') continue;
    if (ehDataHoje(cx.data_hora)) {
      const forma = cx.forma_pagamento || 'Outros';
      const val = Number(cx.valor) || 0;
      mapaPagamentosHoje[forma] = (mapaPagamentosHoje[forma] || 0) + val;
      totalPagamentosHoje += val;
    }
  }

  const topProdutos = Object.values(mapaRanking)
    .sort((a, b) => b.qtd - a.qtd)
    .slice(0, 6);

  const formasHojeOrdenadas = Object.entries(mapaPagamentosHoje).sort((a, b) => b[1] - a[1]);

  // Demonstrativo Hoje por Modo de Venda (Venda Direta, Comanda Aberta, Delivery)
  let totalVendaDiretaHoje = 0;
  let qtdVendaDiretaHoje = 0;
  let totalComandasFechadasHoje = 0;
  let qtdComandasPagasHoje = 0;
  let totalDeliveryCaixaHoje = 0;
  let qtdDeliveryCaixaHoje = 0;

  for (const cx of snapshot.caixa) {
    if (cx.tipo !== 'ENTRADA') continue;
    if (String(cx.forma_pagamento || '').toUpperCase() === 'CANCELADO') continue;
    if (!ehDataHoje(cx.data_hora)) continue;
    const orig = String(cx.origem || '').toLowerCase();
    const desc = String(cx.descricao || '').toLowerCase();
    const val = Number(cx.valor) || 0;
    if (orig.includes('comanda') || desc.includes('comanda')) {
      totalComandasFechadasHoje += val;
      qtdComandasPagasHoje++;
    } else if (orig.includes('delivery') || desc.includes('delivery')) {
      totalDeliveryCaixaHoje += val;
      qtdDeliveryCaixaHoje++;
    } else if (orig.includes('balc') || desc.startsWith('venda')) {
      totalVendaDiretaHoje += val;
      qtdVendaDiretaHoje++;
    }
  }

  // Inclui vendas Fiado de hoje (que não geram entrada imediata no caixa)
  for (const v of vendas) {
    if (!ehDataHoje(v.data_hora)) continue;
    if (!String(v.forma_pagamento || '').toUpperCase().includes('FIADO')) continue;
    const orig = String(v.origem || '').toLowerCase();
    const val = Number(v.valor_total) || 0;
    if (orig.includes('comanda')) {
      totalComandasFechadasHoje += val;
      qtdComandasPagasHoje++;
    } else if (orig.includes('delivery') || orig.includes('telegram') || orig.includes('bot')) {
      totalDeliveryCaixaHoje += val;
      qtdDeliveryCaixaHoje++;
    } else {
      totalVendaDiretaHoje += val;
      qtdVendaDiretaHoje++;
    }
  }

  const comandasAbertasLista = (snapshot.comandas || []).filter(
    (c) => String(c.status || '').trim().toUpperCase() === 'ABERTA'
  );
  const totalComandasAbertas = comandasAbertasLista.reduce((acc, c) => acc + (Number(c.saldo ?? c.total) || 0), 0);
  const totalComandaGeral = totalComandasAbertas + totalComandasFechadasHoje;

  const deliverysHojeLista = (snapshot.delivery || []).filter(
    (d) => ehDataHoje(d.data_hora) && String(d.status || '').toUpperCase() !== 'CANCELADO'
  );
  const totalDeliveryPedidosHoje = deliverysHojeLista.reduce((acc, d) => acc + (Number(d.total) || 0), 0);
  const totalDeliveryHoje = Math.max(totalDeliveryCaixaHoje, totalDeliveryPedidosHoje);
  const qtdDeliveryHoje = Math.max(qtdDeliveryCaixaHoje, deliverysHojeLista.length);

  const modosVendaHoje = [
    {
      chave: 'VENDA_DIRETA',
      label: '🛒 Venda Direta (PDV Balcão)',
      sub: `${qtdVendaDiretaHoje} lançamento(s) hoje`,
      valor: totalVendaDiretaHoje,
      gradiente: 'linear-gradient(90deg, #10b981, #34d399)'
    },
    {
      chave: 'COMANDA',
      label: '🧾 Comandas (Abertas / Hoje)',
      sub: `${comandasAbertasLista.length} aberta(s) • ${qtdComandasPagasHoje} recebimento(s) hoje`,
      valor: totalComandaGeral,
      gradiente: 'linear-gradient(90deg, #f59e0b, #fbbf24)'
    },
    {
      chave: 'DELIVERY',
      label: '🛵 Delivery',
      sub: `${qtdDeliveryHoje} pedido(s)/recebimento(s) hoje`,
      valor: totalDeliveryHoje,
      gradiente: 'linear-gradient(90deg, #3b82f6, #38bdf8)'
    }
  ];
  const totalModosVendaHoje = modosVendaHoje.reduce((acc, m) => acc + m.valor, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {mostrarBannerFiscal && (
        <div
          id="bannerAlertaFiscal"
          className="panel-card"
          style={{
            background: 'rgba(239, 68, 68, 0.14)',
            borderColor: 'rgba(239, 68, 68, 0.45)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            padding: '14px 18px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <ShieldAlert size={24} color="#fca5a5" />
            <div>
              <strong style={{ fontSize: 14.5, display: 'block', color: '#ffffff' }}>
                {diasSemFechamento > 7
                  ? '⚠️ Atenção: Fechamento Fiscal Atrasado!'
                  : isFimDeMes
                  ? '📅 Alerta de Encerramento Mensal: Fechamento Fiscal'
                  : `⚠️ Atenção: ${pagarVencidasOuHoje.length} conta(s) a pagar vencida(s) ou vencendo hoje`}
              </strong>
              <span style={{ fontSize: 12.5, color: '#fecaca' }}>
                {diasSemFechamento > 7
                  ? `Último Fechamento Fiscal há ${diasSemFechamento >= 999 ? 'mais de 7' : diasSemFechamento} dias. `
                  : isFimDeMes
                  ? `Restam ${diasRestantesMes} dias para fechar o mês. `
                  : ''}
                {pagarVencidasOuHoje.length > 0 &&
                  `Obrigações vencidas/hoje: ${formatarMoeda(
                    pagarVencidasOuHoje.reduce((a, c) => a + (Number(c.valor) || 0), 0)
                  )}.`}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {pagarVencidasOuHoje.length > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => (onIrParaObrigacoes ? onIrParaObrigacoes() : onIrAba('financeiro'))}
              >
                Ver Obrigações
              </button>
            )}
            <button
              type="button"
              className="btn"
              style={{ background: '#ef4444', borderColor: '#dc2626', color: '#ffffff', fontWeight: 700 }}
              onClick={onAbrirModalFiscal}
            >
              📑 Fazer Fechamento Fiscal Agora
            </button>
          </div>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Faturamento Hoje</span>
            <TrendingUp size={15} color="#10b981" />
          </div>
          <div className="kpi-value" style={{ color: '#34d399' }}>
            {formatarMoeda(kpis.faturamentoDia)}
          </div>
          <div className="kpi-sub">{kpis.vendasHojeCount} venda(s) registrada(s) hoje</div>
        </div>

        {podeVerFinanceiro && (
          <>
            <div className="kpi-card">
              <div className="kpi-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Faturamento do Mês</span>
                <ShoppingBag size={15} color="#8b5cf6" />
              </div>
              <div className="kpi-value">{formatarMoeda(kpis.faturamentoMes)}</div>
              <div className="kpi-sub">Acumulado no mês corrente</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Saldo do Caixa</span>
                <DollarSign size={15} color="#38bdf8" />
              </div>
              <div
                className="kpi-value"
                style={{ color: kpis.saldoCaixa < 0 ? '#f87171' : '#38bdf8' }}
              >
                {formatarMoeda(kpis.saldoCaixa)}
              </div>
              <div className="kpi-sub">Entradas menos saídas</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Valor em Estoque</span>
                <Package size={15} color="#c4b5fd" />
              </div>
              <div className="kpi-value">{formatarMoeda(kpis.valorEstoqueVenda)}</div>
              <div className="kpi-sub">Custo: {formatarMoeda(kpis.valorEstoqueCusto)}</div>
            </div>
          </>
        )}

        <div className="kpi-card">
          <div className="kpi-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Alertas de Estoque</span>
            <AlertTriangle size={15} color="#f59e0b" />
          </div>
          <div className="kpi-value" style={{ color: kpis.produtosBaixoEstoque > 0 ? '#fbbf24' : '#34d399' }}>
            {kpis.produtosBaixoEstoque}
          </div>
          <div className="kpi-sub">Produtos no mínimo ou zerados</div>
        </div>
      </div>

      {/* RANKING & FORMAS DE PAGAMENTO HOJE (PANORAMA 360°) */}
      <div className="grid-2">
        <div className="panel-card">
          <h3 style={{ fontSize: 16, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Award size={17} color="#fbbf24" />
            <span>🏆 Mais Vendidos (Giro Rápido)</span>
          </h3>
          {topProdutos.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Sem vendas registradas ainda.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {topProdutos.map((item, idx) => {
                const maxQtd = topProdutos[0]?.qtd || 1;
                const pct = Math.min(100, Math.round((item.qtd / maxQtd) * 100));
                return (
                  <div key={item.nome}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                      <span>
                        <strong style={{ color: '#c4b5fd' }}>{idx + 1}º</strong> {item.nome}
                      </span>
                      <span>
                        <strong style={{ color: '#38bdf8' }}>{item.qtd} un</strong>{' '}
                        <span style={{ color: '#34d399', fontSize: 12 }}>({formatarMoeda(item.total)})</span>
                      </span>
                    </div>
                    <div style={{ height: 6, background: 'rgba(148,163,184,0.12)', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #7c3aed, #38bdf8)' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel-card">
          <h3 style={{ fontSize: 16, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <CreditCard size={17} color="#38bdf8" />
            <span>💳 Recebimentos Hoje por Forma de Pagamento</span>
          </h3>
          {formasHojeOrdenadas.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Sem recebimentos registrados hoje ainda.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {formasHojeOrdenadas.map(([forma, val]) => {
                const pct = totalPagamentosHoje > 0 ? Math.round((val / totalPagamentosHoje) * 100) : 0;
                return (
                  <div key={forma}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                      <span>
                        {forma} <span style={{ color: 'var(--text-muted)' }}>({pct}%)</span>
                      </span>
                      <strong style={{ color: '#34d399' }}>{formatarMoeda(val)}</strong>
                    </div>
                    <div style={{ height: 6, background: 'rgba(148,163,184,0.12)', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #10b981, #3b82f6)' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* DEMONSTRATIVO HOJE POR MODO DE VENDA */}
      <div className="panel-card">
        <h3 style={{ fontSize: 16, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <TrendingUp size={17} color="#10b981" />
          <span>📊 Demonstrativo Hoje por Modo de Venda</span>
        </h3>
        {totalModosVendaHoje === 0 && comandasAbertasLista.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Sem vendas diretas, comandas abertas ou deliverys registrados hoje ainda.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {modosVendaHoje.map((m) => {
              const pct = totalModosVendaHoje > 0 ? Math.round((m.valor / totalModosVendaHoje) * 100) : 0;
              return (
                <div key={m.chave}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 13, marginBottom: 4, gap: 8, flexWrap: 'wrap' }}>
                    <span>
                      <strong>{m.label}</strong>{' '}
                      <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        ({pct}% — {m.sub})
                      </span>
                    </span>
                    <strong style={{ color: '#34d399' }}>{formatarMoeda(m.valor)}</strong>
                  </div>
                  <div style={{ height: 6, background: 'rgba(148,163,184,0.12)', borderRadius: 999, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: m.gradiente }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {validadeProxima.length > 0 && (
        <div
          className="panel-card"
          style={{
            borderColor: 'rgba(245, 158, 11, 0.45)',
            background: 'rgba(245, 158, 11, 0.08)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={20} color="#fbbf24" />
            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: '#fde68a' }}>
                Atenção: {validadeProxima.length} produto(s) com validade próxima ou vencida!
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Coloque para vender mais rápido ou em combos/promoções:{' '}
                {validadeProxima
                  .slice(0, 3)
                  .map((p) => `${p.nome} (${String(p.data_validade).split('-').reverse().join('/')})`)
                  .join(', ')}
                {validadeProxima.length > 3 ? ` e mais ${validadeProxima.length - 3}...` : ''}
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-xs btn-primary" onClick={() => onIrAba('estoque')}>
            Ver no Estoque <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* FEED DE VENDAS RECENTES (6 COLUNAS) & ESTOQUE CRÍTICO */}
      <div className="grid-2">
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 16 }}>⚡ Feed de Vendas Recentes</h3>
            <button type="button" className="btn btn-primary" onClick={() => onIrAba('pdv')}>
              <span>Abrir PDV (F2)</span>
              <ArrowRight size={14} />
            </button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Produto</th>
                  <th>Qtd</th>
                  <th>Valor</th>
                  <th>Pgto</th>
                  <th>Origem</th>
                </tr>
              </thead>
              <tbody>
                {vendas.slice(0, 10).map((v) => (
                  <tr key={v.id}>
                    <td>{formatarDataHoraBr(v.data_hora)}</td>
                    <td style={{ fontWeight: 600 }}>{v.produto_nome}</td>
                    <td>{v.quantidade}</td>
                    <td style={{ fontWeight: 700, color: '#34d399' }}>
                      {formatarMoeda(v.valor_total)}
                    </td>
                    <td>
                      <span className="badge badge-purple">{v.forma_pagamento}</span>
                    </td>
                    <td>{v.origem || 'Balcão'}</td>
                  </tr>
                ))}
                {vendas.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      Nenhuma venda registrada nesta unidade ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 16 }}>Reposição de Estoque &amp; Pendências</h3>
            <button
              type="button"
              className="btn"
              onClick={() => onIrAba('estoque')}
            >
              Ir ao Estoque ({criticos.length})
            </button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Atual</th>
                  <th>Mínimo</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {criticos.slice(0, 10).map((p) => (
                  <tr key={p.id}>
                    <td>{p.nome}</td>
                    <td style={{ fontWeight: 700 }}>{p.estoque_atual}</td>
                    <td>{p.estoque_minimo}</td>
                    <td>
                      <span className={`badge ${p.estoque_atual <= 0 ? 'badge-danger' : 'badge-warn'}`}>
                        {p.estoque_atual <= 0 ? 'ZERADO' : 'BAIXO'}
                      </span>
                    </td>
                  </tr>
                ))}
                {criticos.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: '#34d399' }}>
                      Todos os produtos estão acima do estoque mínimo.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
