import {
  CheckCircle2,
  Filter,
  Search
} from 'lucide-react';
import {
  contaPagarEhComissao,
  contaPagarEhTaxaEntrega
} from '../../services/dataRepository';
import {
  formatarDataBr,
  formatarMoeda
} from '../../utils/formatters';
import {
  pillBadgeStyle
} from '../../hooks/useFinanceiro';
import type {
  FiltroPagar
} from '../../hooks/useFinanceiro';
import type { FinanceiroState } from '../../hooks/useFinanceiro';

export function ContasPagarSection({ f }: { f: FinanceiroState }) {
  const {
    subAba,
    busy,
    podeCancelarPagar,
    setContaCancelarModal,
    setMotivoCancelamento,
    filtroPagar,
    setFiltroPagar,
    buscaPagar,
    setBuscaPagar,
    kpisPagar,
    comissoesAcumuladasPorVendedor,
    taxasMotoboyAcumuladas,
    contasPagarFiltradas,
    abrirModalConfirmarPagamento,
    abrirModalPagarComissoesAcumuladas
  } = f;

  return (
    <>
      {subAba === 'pagar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {comissoesAcumuladasPorVendedor.length > 0 && (
            <div
              className="panel-card"
              style={{
                background: 'rgba(16, 185, 129, 0.08)',
                borderColor: 'rgba(16, 185, 129, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: '#a7f3d0' }}>
                💼 Comissões Acumuladas a Pagar (por Vendedor)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {comissoesAcumuladasPorVendedor.map((grp) => (
                  <div
                    key={grp.vendedor}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: 'rgba(15, 23, 42, 0.75)',
                      border: '1px solid var(--border-subtle)',
                      flex: '1 1 260px'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#f8fafc' }}>{grp.vendedor}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {grp.contas.length} comissão(ões) pendente(s)
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <strong style={{ color: '#34d399', fontSize: 15 }}>
                        {formatarMoeda(grp.total)}
                      </strong>
                      <button
                        type="button"
                        className="btn btn-success btn-xs"
                        disabled={busy}
                        onClick={() =>
                          abrirModalPagarComissoesAcumuladas(grp.vendedor, grp.total, grp.contas)
                        }
                      >
                        💸 Pagar Comissão
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {taxasMotoboyAcumuladas.length > 0 && (
            <div
              className="panel-card"
              style={{
                background: 'rgba(56, 189, 248, 0.08)',
                borderColor: 'rgba(56, 189, 248, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: '#bae6fd' }}>
                🛵 Taxas de Entrega Motoboy Acumuladas a Pagar
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {taxasMotoboyAcumuladas.map((grp) => (
                  <div
                    key={grp.motoboy}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: 'rgba(15, 23, 42, 0.75)',
                      border: '1px solid var(--border-subtle)',
                      flex: '1 1 260px'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#f8fafc' }}>{grp.motoboy}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {grp.contas.length} lançamento(s) acumulado(s)
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <strong style={{ color: '#38bdf8', fontSize: 14 }}>
                        {formatarMoeda(grp.total)}
                      </strong>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        disabled={busy}
                        onClick={() =>
                          abrirModalPagarComissoesAcumuladas(`Motoboy: ${grp.motoboy}`, grp.total, grp.contas)
                        }
                      >
                        💸 Pagar Taxas
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="kpi-grid">
            <div className="kpi-card kpi-left-danger">
              <div className="kpi-label">🔴 Vencidas ({kpisPagar.vencidasQtd})</div>
              <div className="kpi-value" style={{ color: '#f87171' }}>
                {formatarMoeda(kpisPagar.vencidasVal)}
              </div>
              <div className="kpi-sub">Contas atrasadas em aberto</div>
            </div>

            <div className="kpi-card kpi-left-warn">
              <div className="kpi-label">🟡 Vence Hoje ({kpisPagar.venceHojeQtd})</div>
              <div className="kpi-value" style={{ color: '#fbbf24' }}>
                {formatarMoeda(kpisPagar.venceHojeVal)}
              </div>
              <div className="kpi-sub">Compromissos com vencimento hoje</div>
            </div>

            <div className="kpi-card kpi-left-ok">
              <div className="kpi-label">🟢 No Prazo ({kpisPagar.noPrazoQtd})</div>
              <div className="kpi-value" style={{ color: '#34d399' }}>
                {formatarMoeda(kpisPagar.noPrazoVal)}
              </div>
              <div className="kpi-sub">Contas futuras programadas</div>
            </div>

            <div className="kpi-card kpi-left-info">
              <div className="kpi-label">📊 Total Pendente ({kpisPagar.qtdPendente})</div>
              <div className="kpi-value" style={{ color: '#38bdf8' }}>
                {formatarMoeda(kpisPagar.totalPendente)}
              </div>
              <div className="kpi-sub">
                Já pagas: {kpisPagar.pagasQtd} ({formatarMoeda(kpisPagar.pagasVal)})
              </div>
            </div>
          </div>

          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <Filter size={14} color="#94a3b8" />
                {(
                  [
                    ['TODAS_PENDENTES', 'Pendentes'],
                    ['VENCIDAS', '🔴 Vencidas'],
                    ['VENCE_HOJE', '🟡 Vence Hoje'],
                    ['NO_PRAZO', '🟢 No Prazo'],
                    ['PAGO', '✅ Pagas'],
                    ['CANCELADO', '🚫 Canceladas'],
                    ['TODAS', 'Todas']
                  ] as [FiltroPagar, string][]
                ).map(([chave, rotulo]) => (
                  <button
                    key={chave}
                    type="button"
                    className={`btn ${filtroPagar === chave ? 'btn-primary' : ''}`}
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={() => setFiltroPagar(chave)}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>

              <div style={{ position: 'relative', minWidth: 240, flex: '1 1 260px', maxWidth: 340 }}>
                <Search
                  size={14}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  type="text"
                  className="field-input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Buscar fornecedor, descrição, ID..."
                  value={buscaPagar}
                  onChange={(e) => setBuscaPagar(e.target.value)}
                />
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Descrição / Fornecedor</th>
                    <th>Forma / Tipo</th>
                    <th>Vencimento</th>
                    <th>Prazo / Status</th>
                    <th style={{ textAlign: 'right' }}>Valor</th>
                    <th style={{ textAlign: 'right' }}>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {contasPagarFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                        Nenhuma conta encontrada para este filtro.
                      </td>
                    </tr>
                  ) : (
                    contasPagarFiltradas.map(({ conta, paga, cancelada, diasDiff }) => (
                      <tr key={conta.id} style={cancelada ? { opacity: 0.72 } : undefined}>
                        <td style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-muted)' }}>
                          {conta.id}
                        </td>
                        <td>
                          <div
                            style={{
                              fontWeight: 700,
                              color: cancelada ? 'var(--text-muted)' : 'var(--text-main)',
                              textDecoration: cancelada ? 'line-through' : 'none'
                            }}
                          >
                            {conta.descricao}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{conta.fornecedor || '-'} • {conta.categoria || 'Geral'}</span>
                            {contaPagarEhComissao(conta) ? (
                              <span
                                style={pillBadgeStyle(
                                  'rgba(16,185,129,0.18)',
                                  '#34d399',
                                  'rgba(16,185,129,0.4)'
                                )}
                              >
                                💼 Comissão
                              </span>
                            ) : contaPagarEhTaxaEntrega(conta) ? (
                              <span
                                style={pillBadgeStyle(
                                  'rgba(245,158,11,0.18)',
                                  '#fbbf24',
                                  'rgba(245,158,11,0.4)'
                                )}
                              >
                                🏍️ Taxa Entrega (TXE)
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <div>{conta.forma_pagamento || 'Boleto'}</div>
                          <span
                            style={
                              conta.tipo_despesa === 'FIXA'
                                ? pillBadgeStyle('rgba(139,92,246,0.2)', '#c4b5fd', 'rgba(139,92,246,0.4)')
                                : pillBadgeStyle('rgba(148,163,184,0.14)', '#cbd5e1', 'rgba(148,163,184,0.25)')
                            }
                          >
                            {conta.tipo_despesa || 'AVULSA'}
                          </span>
                        </td>
                        <td style={{ fontSize: 13 }}>{formatarDataBr(conta.vencimento)}</td>
                        <td>
                          {cancelada ? (
                            <span
                              style={pillBadgeStyle(
                                'rgba(148,163,184,0.18)',
                                '#cbd5e1',
                                'rgba(148,163,184,0.4)'
                              )}
                            >
                              🚫 CANCELADA
                            </span>
                          ) : paga ? (
                            <span
                              style={pillBadgeStyle(
                                'rgba(16,185,129,0.18)',
                                '#34d399',
                                'rgba(16,185,129,0.4)'
                              )}
                            >
                              <CheckCircle2 size={12} />
                              PAGA {conta.data_pagamento ? `(${formatarDataBr(conta.data_pagamento)})` : ''}
                            </span>
                          ) : diasDiff < 0 ? (
                            <span
                              style={pillBadgeStyle(
                                'rgba(239,68,68,0.18)',
                                '#f87171',
                                'rgba(239,68,68,0.45)'
                              )}
                            >
                              🔴 VENCIDA ({Math.abs(diasDiff)}d)
                            </span>
                          ) : diasDiff === 0 ? (
                            <span
                              style={pillBadgeStyle(
                                'rgba(245,158,11,0.18)',
                                '#fbbf24',
                                'rgba(245,158,11,0.45)'
                              )}
                            >
                              🟡 VENCE HOJE
                            </span>
                          ) : (
                            <span
                              style={pillBadgeStyle(
                                'rgba(16,185,129,0.16)',
                                '#34d399',
                                'rgba(16,185,129,0.35)'
                              )}
                            >
                              🟢 NO PRAZO ({diasDiff}d)
                            </span>
                          )}
                        </td>
                        <td
                          style={{
                            textAlign: 'right',
                            fontWeight: 800,
                            color: cancelada ? 'var(--text-muted)' : '#f8fafc',
                            textDecoration: cancelada ? 'line-through' : 'none'
                          }}
                        >
                          {formatarMoeda(conta.valor)}
                          {cancelada && (
                            <div style={{ fontSize: 10.5, fontWeight: 500, textDecoration: 'none' }}>
                              não contabilizado
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {cancelada ? (
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>
                              Cancelada
                            </span>
                          ) : paga ? (
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#34d399' }}>
                              Quitada
                            </span>
                          ) : (
                            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                disabled={busy}
                                className="btn btn-success"
                                style={{ padding: '6px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
                                onClick={() => abrirModalConfirmarPagamento(conta)}
                              >
                                {contaPagarEhComissao(conta)
                                  ? '💸 Pagar Comissão'
                                  : contaPagarEhTaxaEntrega(conta)
                                  ? '💸 Pagar Motoboy'
                                  : '💸 Pagar'}
                              </button>
                              {podeCancelarPagar && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  className="btn btn-danger"
                                  style={{ padding: '6px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
                                  onClick={() => {
                                    setContaCancelarModal(conta);
                                    setMotivoCancelamento('');
                                  }}
                                  title="Cancelar conta a pagar (exclusivo Dono/Admin)"
                                >
                                  🚫 Cancelar
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

    </>
  );
}
