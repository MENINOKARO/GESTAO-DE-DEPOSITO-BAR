import {
  FileCheck2,
  X
} from 'lucide-react';
import {
  formatarMoeda
} from '../../utils/formatters';
import type { CentralOperacionalState } from '../../hooks/useCentralOperacional';

export function FechamentoFiscalView({ c }: { c: CentralOperacionalState }) {
  const {
    sessao,
    snapshot,
    previaFiscal,
    isVendedor,
    modalComissoesVendedor,
    setModalComissoesVendedor,
    minhasComissoes,
    busy,
    modalFiscalAberto,
    setModalFiscalAberto,
    handleConfirmarFiscal
  } = c;

  return (
    <>
      {modalFiscalAberto && (
        <div className="modal-overlay" style={{ zIndex: 85 }}>
          <div className="panel-card" style={{ maxWidth: 540, width: '100%', borderColor: 'rgba(244,63,94,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileCheck2 size={18} color="#34d399" />
                <span>Prévia de Fechamento Fiscal ({previaFiscal.periodoReferencia})</span>
              </h3>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => setModalFiscalAberto(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 14 }}>
              <div className="kpi-card kpi-left-ok" style={{ padding: 10 }}>
                <div className="kpi-label">Entradas Mês</div>
                <strong style={{ color: '#34d399', fontSize: 16 }}>
                  {formatarMoeda(previaFiscal.entradas)}
                </strong>
              </div>
              <div className="kpi-card kpi-left-danger" style={{ padding: 10 }}>
                <div className="kpi-label">Saídas Mês</div>
                <strong style={{ color: '#f87171', fontSize: 16 }}>
                  {formatarMoeda(previaFiscal.saidas)}
                </strong>
              </div>
              <div className="kpi-card kpi-left-purple" style={{ padding: 10 }}>
                <div className="kpi-label">Saldo Líquido</div>
                <strong style={{ color: '#c4b5fd', fontSize: 16 }}>
                  {formatarMoeda(previaFiscal.saldo)}
                </strong>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(30, 41, 59, 0.65)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 12,
                padding: 12,
                fontSize: 13,
                color: 'var(--text-muted)',
                lineHeight: 1.6,
                marginBottom: 14
              }}
            >
              <div>
                Responsável: <strong style={{ color: 'var(--text-main)' }}>{previaFiscal.responsavel}</strong>
              </div>
              <div>
                Lançamentos no período:{' '}
                <strong style={{ color: 'var(--text-main)' }}>{previaFiscal.qtdMovimentos}</strong>
              </div>
              {snapshot.ultimoFechamentoFiscal && (
                <div>
                  Último fechamento registrado:{' '}
                  <strong style={{ color: '#fbbf24' }}>{snapshot.ultimoFechamentoFiscal}</strong>
                </div>
              )}
              <div style={{ marginTop: 6, fontSize: 12 }}>
                Ao confirmar, o marco fiscal será gravado na auditoria da unidade e notificado ao Telegram configurado.
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setModalFiscalAberto(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={handleConfirmarFiscal}
                disabled={busy}
              >
                <FileCheck2 size={15} /> {busy ? 'Consolidando...' : 'Confirmar Fechamento Fiscal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalComissoesVendedor && isVendedor && (
        <div
          className="modal-overlay"
          style={{ zIndex: 120 }}
          onClick={() => setModalComissoesVendedor(false)}
        >
          <div
            className="panel-card"
            style={{ maxWidth: 560, width: '100%', maxHeight: '88vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ fontSize: 17 }}>💼 Minhas Comissões a Receber</h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Vendedor: <strong>{sessao.usuario.nome}</strong>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-xs"
                onClick={() => setModalComissoesVendedor(false)}
              >
                <X size={15} /> Fechar
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'rgba(16, 185, 129, 0.12)',
                padding: '12px 14px',
                borderRadius: 10,
                border: '1px solid rgba(16, 185, 129, 0.35)',
                marginBottom: 12
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, color: '#a7f3d0' }}>
                Total Pendente ({minhasComissoes.pendentes.length}):
              </span>
              <strong style={{ fontSize: 22, color: '#34d399' }}>
                {formatarMoeda(minhasComissoes.totalPendente)}
              </strong>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Descrição</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {[...minhasComissoes.pendentes, ...minhasComissoes.pagas].map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.id}</td>
                      <td>{c.descricao}</td>
                      <td>
                        <span className={`badge ${c.status === 'PAGO' ? 'badge-ok' : 'badge-warn'}`}>
                          {c.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#34d399' }}>
                        {formatarMoeda(c.valor)}
                      </td>
                    </tr>
                  ))}
                  {minhasComissoes.pendentes.length === 0 && minhasComissoes.pagas.length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        Você ainda não possui comissões registradas.
                      </td>
                    </tr>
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
