import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Printer,
  XCircle
} from 'lucide-react';
import {
  aprovarOuRecusarPixDelivery,
  enviarLembretePixDelivery,
  obterMapaComprovantesPixDelivery
} from '../../services/dataRepository';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import {
  imprimirCupomTermicoDelivery,
  montarTextoExtratoCliente,
  setAutoPrintDeliveryEmpresa
} from '../../services/thermalPrintService';
import {
  LABEL_BOTAO,
  PROXIMO_STATUS
} from '../../hooks/useDelivery';
import type { DeliveryState } from '../../hooks/useDelivery';

export function DeliveryKanbanList({ d }: { d: DeliveryState }) {
  const {
    sessao,
    pedidos,
    onNotify,
    onAtualizar,
    secaoAtiva,
    autoPrint,
    setAutoPrint,
    filtroFila,
    setFiltroFila,
    pixMapa,
    setPixMapa,
    busy,
    setBusy,
    pedidosPendentes,
    pedidosExibidos,
    handleMudarStatus
  } = d;

  return (
    <>
      {secaoAtiva === 'fila' && (
      <div id="delivery-fila-pedidos" className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <h3 style={{ fontSize: 16 }}>
            📋 Fila de Pedidos Delivery ({pedidosExibidos.length})
          </h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', color: '#cbd5e1' }}>
              <input
                type="checkbox"
                checked={autoPrint}
                onChange={(e) => {
                  const v = e.target.checked;
                  setAutoPrint(v);
                  setAutoPrintDeliveryEmpresa(sessao.unidadeAtivaId, v);
                }}
              />
              <span>Auto-imprimir novos</span>
            </label>
            <button
              type="button"
              className={`btn btn-xs ${filtroFila === 'PENDENTES' ? 'btn-primary' : ''}`}
              onClick={() => setFiltroFila('PENDENTES')}
            >
              Pendentes ({pedidosPendentes.length})
            </button>
            <button
              type="button"
              className={`btn btn-xs ${filtroFila === 'TODOS' ? 'btn-primary' : ''}`}
              onClick={() => setFiltroFila('TODOS')}
            >
              Todos ({pedidos.length})
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {pedidosExibidos.map((ped) => {
            const prox = PROXIMO_STATUS[ped.status];
            return (
              <div
                key={ped.id}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 14.5 }}>
                      #{ped.pedido} — {ped.cliente}
                    </strong>
                    <span className="badge badge-purple" style={{ fontSize: 10.5 }}>
                      {String(ped.pedido || '').includes('BOT TG')
                        ? 'Telegram'
                        : String(ped.pedido || '').includes('BOT ZAP')
                        ? 'WhatsApp'
                        : 'Manual'}
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {formatarDataHoraBr(ped.data_hora)}
                    </span>
                  </div>
                  <span
                    className={`badge ${
                      ped.status === 'ENTREGUE'
                        ? 'badge-ok'
                        : ped.status === 'CANCELADO'
                        ? 'badge-danger'
                        : 'badge-warn'
                    }`}
                  >
                    {ped.status}
                  </span>
                </div>

                <div style={{ fontSize: 12.5, color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <MapPin size={13} color="#38bdf8" /> {ped.endereco || 'Endereço não informado'}
                  </span>
                  {ped.telefone && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Phone size={13} color="#34d399" /> {ped.telefone}
                    </span>
                  )}
                </div>

                {(() => {
                  const obsLimpa = String(ped.observacoes || '').trim();
                  const ehResumoLegado =
                    !obsLimpa ||
                    /^ver itens$/i.test(obsLimpa) ||
                    ((ped.itens || []).length > 0 && /^\d+x\s+/i.test(obsLimpa) && !obsLimpa.includes('Ref:') && !obsLimpa.includes('Troco'));
                  if (ehResumoLegado) return null;
                  return (
                    <div style={{ fontSize: 12, color: '#fde68a', background: 'rgba(245,158,11,0.1)', padding: '5px 8px', borderRadius: 6 }}>
                      <strong>Obs:</strong> {obsLimpa}
                    </div>
                  );
                })()}

                <div
                  style={{
                    fontSize: 12.5,
                    color: '#e2e8f0',
                    background: 'rgba(2, 6, 23, 0.35)',
                    padding: '8px 10px',
                    borderRadius: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3
                  }}
                >
                  {(ped.itens || []).map((i, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span>➡️ <strong>{i.quantidade}x</strong> {i.produto_nome}</span>
                      <span style={{ color: 'var(--text-muted)' }}>{formatarMoeda(i.subtotal || i.quantidade * i.preco_unitario)}</span>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 4, borderTop: '1px dashed rgba(148,163,184,0.2)' }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      Produtos: {formatarMoeda(ped.valor_produtos)} + Taxa: {formatarMoeda(ped.taxa_entrega)}
                    </div>
                    <strong style={{ color: '#34d399', fontSize: 15 }}>Total: {formatarMoeda(ped.total)}</strong>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 8 }}>
                      ({ped.forma_pagamento}) {ped.entregador ? `• 🛵 ${ped.entregador}` : ''}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(() => {
                      const pixInfo = pixMapa[ped.id];
                      const ehPix = String(ped.forma_pagamento || '').toUpperCase().includes('PIX');
                      const ativoPed = ped.status !== 'ENTREGUE' && ped.status !== 'CANCELADO';
                      const minutosPassados = ped.data_hora
                        ? (Date.now() - new Date(ped.data_hora).getTime()) / 60000
                        : 0;
                      const precisaConfirmarPix = ehPix && ativoPed && pixInfo?.status === 'PENDENTE_CONFIRMACAO';
                      const mostrarLembrete5Min =
                        ehPix &&
                        ativoPed &&
                        pixInfo?.status !== 'APROVADO' &&
                        pixInfo?.status !== 'PENDENTE_CONFIRMACAO' &&
                        minutosPassados >= 5;

                      return (
                        <>
                          {precisaConfirmarPix && (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '4px 8px',
                                borderRadius: 8,
                                background: 'rgba(245, 158, 11, 0.18)',
                                border: '1px solid rgba(245, 158, 11, 0.55)'
                              }}
                            >
                              <AlertTriangle size={13} color="#fbbf24" />
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#fcd34d' }}>
                                Confirmar PIX ({pixInfo.comprovante ? 'Comprovante enviado' : 'Pendente'})
                              </span>
                              <button
                                type="button"
                                className="btn btn-xs btn-success"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    const extrato = montarTextoExtratoCliente(
                                      {
                                        titulo: 'Pedido Delivery',
                                        pedido: ped.pedido || ped.id,
                                        cliente: ped.cliente,
                                        telefoneCliente: ped.telefone,
                                        enderecoCliente: ped.endereco,
                                        itens: (ped.itens || []).map((it) => ({
                                          produto_nome: it.produto_nome,
                                          quantidade: it.quantidade,
                                          subtotal: it.subtotal
                                        })),
                                        taxaExtra: Number(ped.taxa_entrega) || 0,
                                        taxaLabel: 'Taxa Entrega',
                                        total: Number(ped.total) || 0,
                                        formaPagamento: 'PIX'
                                      },
                                      sessao.empresa
                                    );
                                    const r = await aprovarOuRecusarPixDelivery(sessao, ped, true, extrato);
                                    onNotify(r.msg, 'success');
                                    if (r.waUrl) window.open(r.waUrl, '_blank', 'noopener,noreferrer');
                                    setPixMapa(await obterMapaComprovantesPixDelivery(sessao));
                                    await onAtualizar();
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                ✅ Aprovar PIX
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-danger"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    const r = await aprovarOuRecusarPixDelivery(sessao, ped, false);
                                    onNotify(r.msg, 'warning');
                                    if (r.waUrl) window.open(r.waUrl, '_blank', 'noopener,noreferrer');
                                    setPixMapa(await obterMapaComprovantesPixDelivery(sessao));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                ❌ Recusar
                              </button>
                            </div>
                          )}
                          {mostrarLembrete5Min && (
                            <button
                              type="button"
                              className="btn btn-xs"
                              style={{
                                borderColor: '#f59e0b',
                                color: '#fcd34d',
                                background: 'rgba(245, 158, 11, 0.14)'
                              }}
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const r = await enviarLembretePixDelivery(sessao, ped);
                                  onNotify(r.msg, r.ok ? 'info' : 'warning');
                                  if (r.waUrl) window.open(r.waUrl, '_blank', 'noopener,noreferrer');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              title="Pedido PIX aguardando comprovante há mais de 5 minutos"
                            >
                              <Clock size={12} /> Lembrar Comprovante PIX
                            </button>
                          )}
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                      onClick={() => imprimirCupomTermicoDelivery(ped, sessao.empresa)}
                      title="Imprimir cupom em impressora térmica (58mm/80mm)"
                    >
                      <Printer size={13} /> Imprimir
                    </button>
                    {prox && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        onClick={() => void handleMudarStatus(ped, prox)}
                        disabled={busy}
                      >
                        <CheckCircle2 size={13} /> {LABEL_BOTAO[prox]}
                      </button>
                    )}
                    {ped.status !== 'ENTREGUE' && ped.status !== 'CANCELADO' && (
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        onClick={() => void handleMudarStatus(ped, 'CANCELADO')}
                        disabled={busy}
                      >
                        <XCircle size={13} /> Cancelar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {pedidosExibidos.length === 0 && (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
              {filtroFila === 'PENDENTES'
                ? 'Nenhum pedido pendente no momento.'
                : 'Nenhum pedido de delivery registrado ainda.'}
            </div>
          )}
        </div>
      </div>
      )}

    </>
  );
}
