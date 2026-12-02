import {
  CheckCircle2,
  Clock,
  Eye,
  Receipt,
  X,
  XCircle
} from 'lucide-react';
import {
  obterModoCobrancaEmpresa
} from '../../services/dataRepository';
import {
  formatarDataBr,
  formatarMoeda
} from '../../utils/formatters';
import type { AdminMasterState } from '../../hooks/useAdminMaster';

export function FaturasComprovantesModal({ m }: { m: AdminMasterState }) {
  const {
    subAba,
    busy,
    dados,
    filtroComprovante,
    setFiltroComprovante,
    comprovanteAnexoModal,
    setComprovanteAnexoModal,
    fatEmpId,
    setFatEmpId,
    fatValor,
    setFatValor,
    fatForma,
    setFatForma,
    fatRef,
    setFatRef,
    fatRenovar30,
    setFatRenovar30,
    cfgMaster,
    handleAnalisarComprovante,
    handleRegistrarFatura
  } = m;

  return (
    <>
      {subAba === 'pagamentos' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
                <Receipt size={17} color="#38bdf8" /> Comprovantes Enviados pelas Empresas
              </h3>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {(['TODOS', 'PENDENTE', 'APROVADO', 'RECUSADO'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-xs ${filtroComprovante === st ? 'btn-primary' : ''}`}
                    onClick={() => setFiltroComprovante(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Empresa / Pgto</th>
                    <th>Valor / Ref.</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {(dados?.comprovantes || [])
                    .filter((c) => filtroComprovante === 'TODOS' || c.status === filtroComprovante)
                    .map((comp) => (
                      <tr key={comp.id}>
                        <td style={{ fontSize: 12 }}>
                          <strong>{comp.empresa_nome}</strong>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {comp.forma} • {formatarDataBr(comp.criado_em)}
                          </div>
                          {comp.observacao && (
                            <div style={{ fontSize: 11, color: '#cbd5e1' }}>{comp.observacao}</div>
                          )}
                          {comp.motivo_recusa && (
                            <div style={{ fontSize: 11, color: '#f87171' }}>Recusa: {comp.motivo_recusa}</div>
                          )}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <strong style={{ color: '#34d399' }}>{formatarMoeda(comp.valor)}</strong>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{comp.referencia}</div>
                        </td>
                        <td>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background:
                                comp.status === 'APROVADO'
                                  ? 'rgba(16,185,129,0.18)'
                                  : comp.status === 'RECUSADO'
                                  ? 'rgba(239,68,68,0.18)'
                                  : 'rgba(245,158,11,0.18)',
                              color:
                                comp.status === 'APROVADO'
                                  ? '#34d399'
                                  : comp.status === 'RECUSADO'
                                  ? '#f87171'
                                  : '#fbbf24'
                            }}
                          >
                            {comp.status === 'APROVADO' ? (
                              <CheckCircle2 size={11} />
                            ) : comp.status === 'RECUSADO' ? (
                              <XCircle size={11} />
                            ) : (
                              <Clock size={11} />
                            )}
                            {comp.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            {comp.anexo_data_url && (
                              <button
                                type="button"
                                className="btn btn-xs"
                                title="Visualizar comprovante anexado"
                                onClick={() => setComprovanteAnexoModal(comp)}
                              >
                                <Eye size={12} /> Ver
                              </button>
                            )}
                            {comp.status === 'PENDENTE' && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-success"
                                  disabled={busy}
                                  title="Aprovar pagamento e liberar empresa (+30 dias)"
                                  onClick={() => void handleAnalisarComprovante(comp, true, 30)}
                                >
                                  Aprovar (+30d)
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-primary"
                                  disabled={busy}
                                  title="Aprovar pagamento e liberar sem vencimento"
                                  onClick={() => void handleAnalisarComprovante(comp, true, 0)}
                                >
                                  Liberar
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-danger"
                                  disabled={busy}
                                  onClick={() => void handleAnalisarComprovante(comp, false)}
                                >
                                  Recusar
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  {(dados?.comprovantes || []).filter((c) => filtroComprovante === 'TODOS' || c.status === filtroComprovante).length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
                        Nenhum comprovante encontrado nesta fila.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Receipt size={17} color="#34d399" /> Registrar Mensalidade Recebida (SaaS)
            </h3>
            <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={handleRegistrarFatura}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 8 }}>
                <div>
                  <label className="field-label">Empresa</label>
                  <select
                    className="field-select"
                    value={fatEmpId}
                    onChange={(e) => {
                      const idSel = e.target.value;
                      setFatEmpId(idSel);
                      const empSel = (dados?.empresas || []).find((x) => x.id === idSel);
                      if (empSel) {
                        const modo = obterModoCobrancaEmpresa(empSel.id, cfgMaster);
                        const val =
                          modo === 'POR_MOVIMENTACAO'
                            ? Number(cfgMaster.faixa1_valor ?? 120)
                            : empSel.plano === 'ENTERPRISE'
                            ? cfgMaster.valor_enterprise
                            : empSel.plano === 'PRO'
                            ? cfgMaster.valor_pro
                            : cfgMaster.valor_start;
                        setFatValor(String(val));
                      }
                    }}
                  >
                    {(dados?.empresas || []).map((e) => (
                      <option key={e.id} value={e.id}>{e.nome}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Valor (R$)</label>
                  <input className="field-input" value={fatValor} onChange={(e) => setFatValor(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Forma</label>
                  <select className="field-select" value={fatForma} onChange={(e) => setFatForma(e.target.value)}>
                    <option value="PIX">PIX</option>
                    <option value="Cartão">Cartão</option>
                    <option value="Boleto">Boleto</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Competência</label>
                  <input type="month" className="field-input" value={fatRef} onChange={(e) => setFatRef(e.target.value)} />
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                <input type="checkbox" checked={fatRenovar30} onChange={(e) => setFatRenovar30(e.target.checked)} />
                <span>Renovar licença automaticamente (+30 dias e status ATIVO)</span>
              </label>
              <button type="submit" className="btn btn-success" disabled={busy}>
                <CheckCircle2 size={15} /> Registrar Pagamento SaaS
              </button>
            </form>

            <div className="table-wrap" style={{ maxHeight: 230, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th>Ref.</th>
                    <th style={{ textAlign: 'right' }}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {(dados?.faturas || []).map((f) => (
                    <tr key={f.id}>
                      <td style={{ fontSize: 12 }}>
                        <strong>{f.empresa_nome}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.forma} • {formatarDataBr(f.data_pagamento)}</div>
                      </td>
                      <td style={{ fontSize: 12 }}>{f.referencia}</td>
                      <td style={{ textAlign: 'right', color: '#34d399', fontWeight: 700 }}>{formatarMoeda(f.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL VISUALIZAR ANEXO DO COMPROVANTE */}
      {comprovanteAnexoModal && (
        <div className="modal-overlay" onClick={() => setComprovanteAnexoModal(null)}>
          <div className="modal-card" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ fontSize: 16, margin: 0 }}>
                Comprovante — {comprovanteAnexoModal.empresa_nome} ({formatarMoeda(comprovanteAnexoModal.valor)})
              </h3>
              <button type="button" className="btn btn-xs" onClick={() => setComprovanteAnexoModal(null)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
              {comprovanteAnexoModal.forma} • Ref. {comprovanteAnexoModal.referencia} • {comprovanteAnexoModal.anexo_nome || 'Anexo'}
            </div>
            {comprovanteAnexoModal.anexo_data_url?.startsWith('data:image/') ? (
              <img
                src={comprovanteAnexoModal.anexo_data_url}
                alt="Comprovante"
                style={{ width: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: 8, background: '#0f172a' }}
              />
            ) : comprovanteAnexoModal.anexo_data_url ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <iframe
                  title="Comprovante PDF"
                  src={comprovanteAnexoModal.anexo_data_url}
                  style={{ width: '100%', height: '60vh', border: 'none', borderRadius: 8, background: '#fff' }}
                />
                <a
                  href={comprovanteAnexoModal.anexo_data_url}
                  download={comprovanteAnexoModal.anexo_nome || 'comprovante.pdf'}
                  className="btn btn-primary"
                  style={{ textDecoration: 'none', alignSelf: 'flex-start' }}
                >
                  Baixar Comprovante
                </a>
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)' }}>Nenhum arquivo anexado.</p>
            )}
          </div>
        </div>
      )}

    </>
  );
}
