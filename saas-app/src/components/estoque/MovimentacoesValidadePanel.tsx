import {
  Fragment
} from 'react';
import {
  Paperclip,
  X
} from 'lucide-react';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import type { EstoqueState } from '../../hooks/useEstoque';

export function MovimentacoesValidadePanel({ e }: { e: EstoqueState }) {
  const {
    modalHistoricoCompras,
    setModalHistoricoCompras,
    filtroHistNf,
    setFiltroHistNf,
    compraExpandidaId,
    setCompraExpandidaId,
    anexandoParaId,
    setAnexandoParaId,
    enviandoNfTardia,
    inputNfTardiaRef,
    comprasSemNf,
    historicoComprasAgrupado,
    listaHistoricoExibida,
    handleAnexarNfTardiaChange
  } = e;

  return (
    <>
      {modalHistoricoCompras && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 820, width: '100%', maxHeight: '90vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 17 }}>📋 Histórico de Compras &amp; Notas Fiscais</h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {comprasSemNf.length > 0
                    ? `⚠️ ${comprasSemNf.length} compra(s) aguardando anexo de Nota Fiscal`
                    : '✅ Todas as compras registradas possuem Nota Fiscal anexada'}
                </div>
              </div>
              <button type="button" className="btn btn-xs" onClick={() => setModalHistoricoCompras(false)}>
                <X size={15} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-xs ${filtroHistNf === 'SEM_NF' ? 'btn-primary' : ''}`}
                onClick={() => setFiltroHistNf('SEM_NF')}
              >
                ⚠️ Sem Nota Fiscal ({comprasSemNf.length})
              </button>
              <button
                type="button"
                className={`btn btn-xs ${filtroHistNf === 'TODAS' ? 'btn-primary' : ''}`}
                onClick={() => setFiltroHistNf('TODAS')}
              >
                📋 Todas as Compras ({historicoComprasAgrupado.length})
              </button>
            </div>

            <input
              ref={inputNfTardiaRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleAnexarNfTardiaChange}
              style={{ display: 'none' }}
            />

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Data</th>
                    <th>Fornecedor</th>
                    <th>Pgto</th>
                    <th>Total</th>
                    <th>Nota Fiscal</th>
                  </tr>
                </thead>
                <tbody>
                  {listaHistoricoExibida.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                        {filtroHistNf === 'SEM_NF'
                          ? '✅ Nenhuma compra aguardando Nota Fiscal!'
                          : 'Nenhuma compra registrada ainda.'}
                      </td>
                    </tr>
                  ) : (
                    listaHistoricoExibida.map((c) => {
                      const expandida = compraExpandidaId === c.idCompra;
                      return (
                        <Fragment key={c.idCompra}>
                          <tr
                            onClick={() => setCompraExpandidaId(expandida ? '' : c.idCompra)}
                            style={{ cursor: 'pointer', background: expandida ? 'rgba(56,189,248,0.08)' : undefined }}
                            title="Clique para ver os itens desta compra"
                          >
                            <td>
                              <code style={{ color: '#38bdf8' }}>{c.idCompra}</code>
                              <span style={{ marginLeft: 6, fontSize: 10.5, color: 'var(--text-muted)' }}>
                                {expandida ? '▲' : '▼'}
                              </span>
                            </td>
                            <td>{formatarDataHoraBr(c.data_hora)}</td>
                            <td>
                              <strong>{c.fornecedor}</strong>
                              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                {c.itensCount} item(ns) • {c.operador}
                              </div>
                            </td>
                            <td>{c.forma}</td>
                            <td style={{ color: '#34d399', fontWeight: 700 }}>{formatarMoeda(c.total)}</td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {c.temNf ? (
                                <a
                                  href={c.nfUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="btn btn-xs"
                                  style={{ borderColor: '#10b981', color: '#34d399', textDecoration: 'none' }}
                                >
                                  📎 Ver NF
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  style={{ borderColor: '#f59e0b', color: '#fbbf24' }}
                                  disabled={enviandoNfTardia}
                                  onClick={() => {
                                    setAnexandoParaId(c.idCompra);
                                    inputNfTardiaRef.current?.click();
                                  }}
                                >
                                  <Paperclip size={12} />{' '}
                                  {enviandoNfTardia && anexandoParaId === c.idCompra ? 'Enviando...' : 'Anexar NF'}
                                </button>
                              )}
                            </td>
                          </tr>
                          {expandida && (
                            <tr>
                              <td colSpan={6} style={{ background: 'rgba(15, 23, 42, 0.55)', padding: '10px 14px' }}>
                                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 6 }}>
                                  Itens da compra {c.idCompra} ({c.itens.length}):
                                </div>
                                <table className="data-table" style={{ fontSize: 12 }}>
                                  <thead>
                                    <tr>
                                      <th>Produto</th>
                                      <th style={{ textAlign: 'right' }}>Qtd</th>
                                      <th style={{ textAlign: 'right' }}>Custo Unit.</th>
                                      <th style={{ textAlign: 'right' }}>Subtotal</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {c.itens.map((it) => (
                                      <tr key={it.id}>
                                        <td>{it.produto_nome}</td>
                                        <td style={{ textAlign: 'right' }}>{it.quantidade}</td>
                                        <td style={{ textAlign: 'right' }}>{formatarMoeda(it.custo_unitario)}</td>
                                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#34d399' }}>
                                          {formatarMoeda(it.valor_total)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                        </Fragment>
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
