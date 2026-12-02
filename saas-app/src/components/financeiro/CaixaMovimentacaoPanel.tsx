import {
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { movimentoCaixaEstaCancelado } from '../../services/dataRepository';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import {
  pillBadgeStyle
} from '../../hooks/useFinanceiro';
import type {
  FiltroCaixa
} from '../../hooks/useFinanceiro';
import type { FinanceiroState } from '../../hooks/useFinanceiro';

export function CaixaMovimentacaoPanel({ f }: { f: FinanceiroState }) {
  const {
    subAba,
    isDono,
    setMovConverter,
    setNovaFormaConverter,
    filtroCaixa,
    setFiltroCaixa,
    buscaCaixa,
    setBuscaCaixa,
    resumoCaixa,
    movimentacoesFiltradas
  } = f;

  return (
    <>
      {subAba === 'caixa' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="kpi-grid">
            <div className="kpi-card kpi-left-ok">
              <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingUp size={13} /> Entradas do Período
              </div>
              <div className="kpi-value" style={{ color: '#34d399' }}>
                {formatarMoeda(resumoCaixa.entradas)}
              </div>
            </div>

            <div className="kpi-card kpi-left-danger">
              <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <TrendingDown size={13} /> Saídas do Período
              </div>
              <div className="kpi-value" style={{ color: '#f87171' }}>
                {formatarMoeda(resumoCaixa.saidas)}
              </div>
            </div>

            <div className="kpi-card kpi-left-info">
              <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Wallet size={13} /> Saldo Líquido
              </div>
              <div
                className="kpi-value"
                style={{ color: resumoCaixa.saldoLiquido >= 0 ? '#38bdf8' : '#f87171' }}
              >
                {formatarMoeda(resumoCaixa.saldoLiquido)}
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
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(['TODOS', 'ENTRADA', 'SAIDA'] as FiltroCaixa[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`btn ${filtroCaixa === f ? 'btn-primary' : ''}`}
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={() => setFiltroCaixa(f)}
                  >
                    {f === 'TODOS' ? 'Todos' : f === 'ENTRADA' ? '🟢 Entradas' : '🔴 Saídas'}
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
                  placeholder="Buscar descrição, forma, operador..."
                  value={buscaCaixa}
                  onChange={(e) => setBuscaCaixa(e.target.value)}
                />
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Data/Hora</th>
                    <th>Tipo</th>
                    <th>Descrição</th>
                    <th>Forma</th>
                    <th>Origem</th>
                    <th>Operador</th>
                    <th style={{ textAlign: 'right' }}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {movimentacoesFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                        Nenhuma movimentação registrada no caixa.
                      </td>
                    </tr>
                  ) : (
                    movimentacoesFiltradas.map((m) => {
                      const ehCancelado = movimentoCaixaEstaCancelado(m);
                      return (
                      <tr key={m.id} style={ehCancelado ? { opacity: 0.7 } : undefined}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--text-muted)' }}>
                          {formatarDataHoraBr(m.data_hora)}
                        </td>
                        <td>
                          {ehCancelado ? (
                            <span
                              style={pillBadgeStyle(
                                'rgba(148,163,184,0.18)',
                                '#cbd5e1',
                                'rgba(148,163,184,0.4)'
                              )}
                            >
                              CANCELADA
                            </span>
                          ) : m.tipo === 'ENTRADA' ? (
                            <span
                              style={pillBadgeStyle(
                                'rgba(16,185,129,0.18)',
                                '#34d399',
                                'rgba(16,185,129,0.4)'
                              )}
                            >
                              ENTRADA
                            </span>
                          ) : (
                            <span
                              style={pillBadgeStyle(
                                'rgba(239,68,68,0.18)',
                                '#f87171',
                                'rgba(239,68,68,0.4)'
                              )}
                            >
                              SAÍDA
                            </span>
                          )}
                        </td>
                        <td style={{ fontWeight: 600 }}>{m.descricao}</td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{m.forma_pagamento || '-'}</span>
                            {isDono &&
                              !ehCancelado &&
                              m.tipo === 'ENTRADA' &&
                              /^OUTROS?$/i.test(String(m.forma_pagamento || '').trim()) && (
                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  style={{
                                    padding: '2px 7px',
                                    fontSize: 10.5,
                                    borderColor: '#f59e0b',
                                    color: '#fbbf24'
                                  }}
                                  onClick={() => {
                                    setMovConverter(m);
                                    setNovaFormaConverter('PIX');
                                  }}
                                  title="Converter forma de pagamento (exclusivo Dono)"
                                >
                                  <RefreshCw size={10} /> Converter
                                </button>
                              )}
                          </div>
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--text-dim)' }}>{m.origem || '-'}</td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {m.operador || '-'}
                        </td>
                        <td
                          style={{
                            textAlign: 'right',
                            fontWeight: 800,
                            color: ehCancelado
                              ? 'var(--text-muted)'
                              : m.tipo === 'ENTRADA'
                              ? '#34d399'
                              : '#f87171',
                            textDecoration: ehCancelado ? 'line-through' : 'none'
                          }}
                        >
                          {ehCancelado
                            ? formatarMoeda(m.valor)
                            : `${m.tipo === 'ENTRADA' ? '+' : '-'} ${formatarMoeda(m.valor)}`}
                          {ehCancelado && (
                            <div style={{ fontSize: 10.5, fontWeight: 500, textDecoration: 'none' }}>
                              não contabilizado
                            </div>
                          )}
                        </td>
                      </tr>
                      );
                    })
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
