import {
  Filter,
  MessageCircle,
  Search,
  Send
} from 'lucide-react';
import {
  formatarDataBr,
  formatarMoeda
} from '../../utils/formatters';
import {
  pillBadgeStyle
} from '../../hooks/useFinanceiro';
import type {
  FiltroReceber
} from '../../hooks/useFinanceiro';
import type { FinanceiroState } from '../../hooks/useFinanceiro';

export function ContasReceberFiadoSection({ f }: { f: FinanceiroState }) {
  const {
    subAba,
    busy,
    filtroReceber,
    setFiltroReceber,
    buscaReceber,
    setBuscaReceber,
    kpisReceber,
    contasReceberFiltradas,
    abrirModalReceberFiado,
    handleCobrarMensageiro
  } = f;

  return (
    <>
      {subAba === 'receber' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="kpi-grid">
            <div className="kpi-card kpi-left-danger">
              <div className="kpi-label">💰 Saldo a Receber</div>
              <div className="kpi-value" style={{ color: '#f87171' }}>
                {formatarMoeda(kpisReceber.saldoAReceber)}
              </div>
              <div className="kpi-sub">Total em aberto na praça</div>
            </div>

            <div className="kpi-card kpi-left-warn">
              <div className="kpi-label">👥 Clientes com Débito</div>
              <div className="kpi-value" style={{ color: '#fbbf24' }}>
                {kpisReceber.clientesComDebito}
              </div>
              <div className="kpi-sub">Clientes distintos pendentes</div>
            </div>

            <div className="kpi-card kpi-left-info">
              <div className="kpi-label">📄 Fiados em Aberto</div>
              <div className="kpi-value" style={{ color: '#38bdf8' }}>
                {kpisReceber.fiadosEmAberto}
              </div>
              <div className="kpi-sub">Títulos aguardando quitação</div>
            </div>

            <div className="kpi-card kpi-left-ok">
              <div className="kpi-label">✅ Total Já Recebido</div>
              <div className="kpi-value" style={{ color: '#34d399' }}>
                {formatarMoeda(kpisReceber.totalJaRecebido)}
              </div>
              <div className="kpi-sub">Amortizações e quitações registradas</div>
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
                    ['TODOS_PENDENTES', 'Pendentes'],
                    ['PARCIAL', '🟡 Parciais'],
                    ['QUITADO', '✅ Quitados'],
                    ['TODOS', 'Todos']
                  ] as [FiltroReceber, string][]
                ).map(([chave, rotulo]) => (
                  <button
                    key={chave}
                    type="button"
                    className={`btn ${filtroReceber === chave ? 'btn-primary' : ''}`}
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={() => setFiltroReceber(chave)}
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
                  placeholder="Buscar cliente, telefone, origem..."
                  value={buscaReceber}
                  onChange={(e) => setBuscaReceber(e.target.value)}
                />
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Cliente</th>
                    <th>Origem</th>
                    <th style={{ textAlign: 'right' }}>Total Original</th>
                    <th style={{ textAlign: 'right' }}>Já Pago</th>
                    <th style={{ textAlign: 'right' }}>Saldo Devedor</th>
                    <th>Status</th>
                    <th>Data</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {contasReceberFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                        Nenhum título encontrado para este filtro.
                      </td>
                    </tr>
                  ) : (
                    contasReceberFiltradas.map(
                      ({
                        conta,
                        telefone,
                        totalOriginal,
                        jaPago,
                        saldoDevedor,
                        estaQuitado,
                        estaParcial
                      }) => (
                        <tr key={conta.id}>
                          <td style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-muted)' }}>
                            {conta.id}
                          </td>
                          <td>
                            <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                              {conta.cliente}
                            </div>
                            {telefone && (
                              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                📞 {telefone}
                              </div>
                            )}
                          </td>
                          <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {conta.comanda_origem || conta.descricao || 'PDV / Venda'}
                          </td>
                          <td style={{ textAlign: 'right', fontSize: 13, color: 'var(--text-muted)' }}>
                            {formatarMoeda(totalOriginal)}
                          </td>
                          <td style={{ textAlign: 'right', fontSize: 13, fontWeight: 600, color: '#34d399' }}>
                            {formatarMoeda(jaPago)}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#f8fafc' }}>
                            {formatarMoeda(saldoDevedor)}
                          </td>
                          <td>
                            {estaQuitado ? (
                              <span
                                style={pillBadgeStyle(
                                  'rgba(16,185,129,0.18)',
                                  '#34d399',
                                  'rgba(16,185,129,0.4)'
                                )}
                              >
                                ✅ QUITADO
                              </span>
                            ) : estaParcial ? (
                              <span
                                style={pillBadgeStyle(
                                  'rgba(245,158,11,0.18)',
                                  '#fbbf24',
                                  'rgba(245,158,11,0.45)'
                                )}
                              >
                                🟡 PARCIAL
                              </span>
                            ) : (
                              <span
                                style={pillBadgeStyle(
                                  'rgba(239,68,68,0.18)',
                                  '#f87171',
                                  'rgba(239,68,68,0.45)'
                                )}
                              >
                                🔴 EM ABERTO
                              </span>
                            )}
                          </td>
                          <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {formatarDataBr(conta.data)}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {estaQuitado ? (
                              <span style={{ fontSize: 12, fontWeight: 700, color: '#34d399' }}>
                                Recebido
                              </span>
                            ) : (
                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                                <button
                                  type="button"
                                  disabled={busy}
                                  className="btn btn-success"
                                  style={{ padding: '6px 10px', fontSize: 12 }}
                                  onClick={() => abrirModalReceberFiado(conta)}
                                >
                                  💵 Receber
                                </button>
                                <button
                                  type="button"
                                  className="btn"
                                  style={{
                                    padding: '6px 10px',
                                    fontSize: 12,
                                    background: 'rgba(22, 163, 74, 0.22)',
                                    borderColor: 'rgba(34, 197, 94, 0.45)',
                                    color: '#4ade80'
                                  }}
                                  title="Enviar lembrete via WhatsApp com Chave PIX"
                                  onClick={() => handleCobrarMensageiro(conta, telefone, saldoDevedor, 'WHATSAPP')}
                                >
                                  <MessageCircle size={13} />
                                  <span>WhatsApp</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn"
                                  style={{
                                    padding: '6px 10px',
                                    fontSize: 12,
                                    background: 'rgba(14, 165, 233, 0.2)',
                                    borderColor: 'rgba(56, 189, 248, 0.45)',
                                    color: '#38bdf8'
                                  }}
                                  title="Enviar lembrete via Telegram com Chave PIX"
                                  onClick={() => handleCobrarMensageiro(conta, telefone, saldoDevedor, 'TELEGRAM')}
                                >
                                  <Send size={13} />
                                  <span>Telegram</span>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    )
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
