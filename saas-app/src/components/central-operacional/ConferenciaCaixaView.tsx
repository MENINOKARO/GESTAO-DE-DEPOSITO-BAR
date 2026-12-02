import {
  Calculator,
  CheckCircle2,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X
} from 'lucide-react';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import type { CentralOperacionalState } from '../../hooks/useCentralOperacional';

export function ConferenciaCaixaView({ c }: { c: CentralOperacionalState }) {
  const {
    sessao,
    previaConf,
    gestoresDisponiveis,
    busy,
    modalConfAberto,
    setModalConfAberto,
    modoBaseConf,
    saldoContado,
    setSaldoContado,
    gestorDestinatario,
    setGestorDestinatario,
    autoAprovarConf,
    setAutoAprovarConf,
    obsConf,
    setObsConf,
    alternarModoBaseConf,
    ajustarValorContado,
    handleConfirmarConferencia,
    diferenca,
    difSemDivergencia,
    baseEsperadaConf,
    difSobra,
    isGestor
  } = c;

  return (
    <>
      {modalConfAberto && (
        <div className="modal-overlay" style={{ zIndex: 85 }}>
          <div className="panel-card" style={{ maxWidth: 640, width: '100%', maxHeight: '92vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Calculator size={18} color="#38bdf8" />
                <span>Prévia &amp; Conferência de Caixa</span>
              </h3>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => setModalConfAberto(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 12 }}>
              <div className="kpi-card kpi-left-ok" style={{ padding: 10 }}>
                <div className="kpi-label">Entradas Hoje</div>
                <strong style={{ color: '#34d399', fontSize: 15 }}>
                  {formatarMoeda(previaConf.entradasHoje)}
                </strong>
              </div>
              <div className="kpi-card kpi-left-danger" style={{ padding: 10 }}>
                <div className="kpi-label">Saídas Hoje</div>
                <strong style={{ color: '#f87171', fontSize: 15 }}>
                  {formatarMoeda(previaConf.saidasHoje)}
                </strong>
              </div>
              <div className="kpi-card kpi-left-info" style={{ padding: 10 }}>
                <div className="kpi-label">Saldo Geral</div>
                <strong style={{ color: '#38bdf8', fontSize: 15 }}>
                  {formatarMoeda(previaConf.saldoSistema)}
                </strong>
              </div>
              <div className="kpi-card kpi-left-warn" style={{ padding: 10 }}>
                <div className="kpi-label">💵 Gaveta (Dinheiro)</div>
                <strong style={{ color: '#fbbf24', fontSize: 15 }}>
                  {formatarMoeda(previaConf.saldoDinheiroGaveta)}
                </strong>
              </div>
            </div>

            {/* DISCRIMINAÇÃO POR FORMA DE PAGAMENTO */}
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.72)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: 10,
                marginBottom: 12
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 8, textTransform: 'uppercase' }}>
                📊 Recebimentos Discriminados por Forma de Pagamento
              </div>
              {previaConf.porFormaPagamento.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Nenhum recebimento registrado hoje.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                  {previaConf.porFormaPagamento.map((fp) => (
                    <div
                      key={fp.forma}
                      style={{
                        background: 'rgba(30, 41, 59, 0.75)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 8,
                        padding: '7px 10px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc' }}>{fp.forma}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                          {fp.qtd} {fp.qtd === 1 ? 'lançamento' : 'lançamentos'}
                        </div>
                      </div>
                      <strong style={{ color: '#34d399', fontSize: 13.5 }}>
                        {formatarMoeda(fp.valor)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* EXTRATO DESCRITO DE CADA RECEBIMENTO / SAÍDA DE HOJE */}
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.72)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: 10,
                marginBottom: 12
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 8, textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between' }}>
                <span>🧾 Detalhamento Individual dos Recebimentos de Hoje ({previaConf.movimentosHoje.length})</span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>Hora • Forma • Descrição • Valor</span>
              </div>
              {previaConf.movimentosHoje.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: 10 }}>
                  Nenhuma movimentação registrada hoje.
                </div>
              ) : (
                <div className="table-wrap" style={{ maxHeight: 165, overflowY: 'auto' }}>
                  <table className="data-table" style={{ fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>Hora</th>
                        <th>Forma</th>
                        <th>Descrição / Origem</th>
                        <th style={{ textAlign: 'right' }}>Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previaConf.movimentosHoje.map((m) => (
                        <tr key={m.id}>
                          <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                            {formatarDataHoraBr(m.data_hora).split(' ')[1] || formatarDataHoraBr(m.data_hora)}
                          </td>
                          <td>
                            <span className="badge badge-purple">{m.forma_pagamento || 'Outros'}</span>
                          </td>
                          <td style={{ fontWeight: 600 }}>{m.descricao || m.origem}</td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontWeight: 700,
                              color: m.tipo === 'ENTRADA' ? '#34d399' : '#f87171',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {m.tipo === 'ENTRADA' ? '+' : '-'} {formatarMoeda(m.valor)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                  <label className="field-label" style={{ marginBottom: 0 }}>
                    {modoBaseConf === 'DINHEIRO_GAVETA'
                      ? '💵 Dinheiro Físico Contado na Gaveta (R$)'
                      : '💰 Valor Total Contado (Todas as Formas) (R$)'}
                  </label>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className={`btn btn-xs ${modoBaseConf === 'DINHEIRO_GAVETA' ? 'btn-primary' : ''}`}
                      onClick={() => alternarModoBaseConf('DINHEIRO_GAVETA')}
                    >
                      💵 Conferir Só Gaveta ({formatarMoeda(previaConf.saldoDinheiroGaveta)})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-xs ${modoBaseConf === 'GERAL' ? 'btn-primary' : ''}`}
                      onClick={() => alternarModoBaseConf('GERAL')}
                    >
                      📊 Conferir Total Geral ({formatarMoeda(previaConf.saldoSistema)})
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => ajustarValorContado(-10)}
                  >
                    <Minus size={12} /> 10
                  </button>
                  <input
                    type="number"
                    step="0.01"
                    className="field-input"
                    style={{ flex: 1, minWidth: 140, fontSize: 16, fontWeight: 700 }}
                    value={saldoContado}
                    onChange={(e) => setSaldoContado(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => ajustarValorContado(10)}
                  >
                    <Plus size={12} /> 10
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setSaldoContado(baseEsperadaConf.toFixed(2))}
                  >
                    Igualar ao Esperado ({formatarMoeda(baseEsperadaConf)})
                  </button>
                </div>
              </div>

              {/* CAIXA DINÂMICA DE DIVERGÊNCIA */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: `1px solid ${
                    difSemDivergencia
                      ? 'rgba(16,185,129,0.45)'
                      : difSobra
                        ? 'rgba(245,158,11,0.45)'
                        : 'rgba(239,68,68,0.5)'
                  }`,
                  background: difSemDivergencia
                    ? 'rgba(16,185,129,0.12)'
                    : difSobra
                      ? 'rgba(245,158,11,0.12)'
                      : 'rgba(239,68,68,0.12)',
                  color: difSemDivergencia ? '#34d399' : difSobra ? '#fbbf24' : '#f87171',
                  fontSize: 13,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {difSemDivergencia ? <CheckCircle2 size={16} /> : <ShieldAlert size={16} />}
                  {difSemDivergencia
                    ? 'Caixa batido! Sem divergência.'
                    : difSobra
                      ? 'Sobra de caixa detectada'
                      : 'Falta / quebra de caixa detectada'}
                </span>
                <span>{formatarMoeda(diferenca)}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Gestor Destinatário para Validação</label>
                  <select
                    className="field-select"
                    value={gestorDestinatario}
                    onChange={(e) => setGestorDestinatario(e.target.value)}
                  >
                    {gestoresDisponiveis.length === 0 ? (
                      <option value={sessao.usuario.nome}>{sessao.usuario.nome}</option>
                    ) : (
                      gestoresDisponiveis.map((g) => (
                        <option key={g.id} value={g.nome}>
                          {g.nome} ({g.perfil})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {isGestor && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 13,
                      color: 'var(--text-main)',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={autoAprovarConf}
                      onChange={(e) => setAutoAprovarConf(e.target.checked)}
                    />
                    <span>Auto-Aprovar Conferência imediatamente (perfil gestor)</span>
                  </label>
                )}

                <div>
                  <label className="field-label">Observação da Conferência</label>
                  <input
                    className="field-input"
                    placeholder="Ex: Caixa conferido no fechamento do turno"
                    value={obsConf}
                    onChange={(e) => setObsConf(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" className="btn" onClick={() => setModalConfAberto(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmarConferencia}
                  disabled={busy}
                >
                  <ShieldCheck size={15} /> {busy ? 'Gravando...' : 'Confirmar Conferência'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </>
  );
}
