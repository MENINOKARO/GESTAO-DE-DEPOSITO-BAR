import { useState, type FormEvent } from 'react';
import { Bike, CheckCircle2, MapPin, Pencil, Plus, Send, Trash2, UserCheck, Users, X } from 'lucide-react';
import type { DeliveryPedido, Empresa, Motoboy, SessaoAtiva } from '../types/domain';
import {
  atualizarStatusDelivery,
  excluirMotoboyEmpresa,
  notificarMotoboyDespachoWhatsApp,
  salvarMotoboyEmpresa
} from '../services/dataRepository';
import { formatarDataHoraBr, formatarMoeda, formatarTelefoneBr } from '../utils/formatters';

interface MonitorDeliveryTabProps {
  sessao: SessaoAtiva;
  empresa: Empresa;
  pedidos: DeliveryPedido[];
  motoboys: Motoboy[];
  somenteCadastro?: boolean;
  onIrParaPedidoDelivery?: (pedidoId: string) => void;
  onNotify: (msg: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
  onAtualizar: () => Promise<void>;
}

export function MonitorDeliveryTab({
  sessao,
  empresa,
  pedidos,
  motoboys,
  somenteCadastro = false,
  onIrParaPedidoDelivery,
  onNotify,
  onAtualizar
}: MonitorDeliveryTabProps) {
  const [busy, setBusy] = useState(false);
  const [motoboyPorPedido, setMotoboyPorPedido] = useState<Record<string, string>>({});
  const [mostrarCadastro, setMostrarCadastro] = useState(false);
  const [cardMotoboyAtivo, setCardMotoboyAtivo] = useState<'em_rota' | 'cadastrados' | null>(null);
  const [modalCadastroAberto, setModalCadastroAberto] = useState(false);

  // Cadastro / Edição de Motoboy
  const [editMotoboyId, setEditMotoboyId] = useState('');
  const [nome, setNome] = useState('');
  const [apelido, setApelido] = useState('');
  const [veiculo, setVeiculo] = useState('');
  const [placa, setPlaca] = useState('');
  const [telefone, setTelefone] = useState('');

  function limparFormMotoboy() {
    setEditMotoboyId('');
    setNome('');
    setApelido('');
    setVeiculo('');
    setPlaca('');
    setTelefone('');
  }

  function iniciarEdicaoMotoboy(m: Motoboy) {
    setEditMotoboyId(m.id);
    setNome(m.nome || '');
    setApelido(m.apelido || '');
    setVeiculo(m.veiculo || '');
    setPlaca(m.placa || '');
    setTelefone(m.telefone || '');
    if (somenteCadastro) {
      setModalCadastroAberto(true);
    } else {
      setMostrarCadastro(true);
    }
  }

  // Pedidos disponíveis para entrega (mais antigos primeiro)
  const filaEntrega = [...pedidos]
    .filter((p) => p.status === 'PENDENTE' || p.status === 'PREPARANDO' || p.status === 'EM_ROTA')
    .sort((a, b) => new Date(a.data_hora || 0).getTime() - new Date(b.data_hora || 0).getTime());

  const disponiveis = filaEntrega.filter((p) => p.status === 'PREPARANDO' || p.status === 'PENDENTE');
  const emRota = filaEntrega.filter((p) => p.status === 'EM_ROTA');
  const motoboysAtivos = motoboys.filter((m) => m.ativo);

  async function handleSalvarMotoboy(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim() || !telefone.trim()) {
      onNotify('Informe pelo menos Nome e Telefone do motoboy.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await salvarMotoboyEmpresa(sessao, {
        id: editMotoboyId || undefined,
        nome,
        apelido,
        veiculo,
        placa,
        telefone,
        ativo: true
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        limparFormMotoboy();
        setModalCadastroAberto(false);
        await onAtualizar();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleExpedir(ped: DeliveryPedido) {
    const motoboyId = motoboyPorPedido[ped.id] || '';
    const moto = motoboysAtivos.find((m) => m.id === motoboyId);
    if (!moto) {
      onNotify('Selecione o motoboy que fará a entrega antes de expedir.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const nomeEntregador = moto.apelido || moto.nome;
      const res = await atualizarStatusDelivery(sessao, ped, 'EM_ROTA', nomeEntregador);
      if (res.ok) {
        const notif = await notificarMotoboyDespachoWhatsApp(empresa, moto, ped);
        if (notif.ok && notif.viaApi) {
          onNotify(`🛵 Pedido #${ped.pedido} expedido! WhatsApp enviado para ${nomeEntregador}.`, 'success');
        } else if (notif.waUrl) {
          window.open(notif.waUrl, '_blank', 'noopener,noreferrer');
          onNotify(`🛵 Pedido #${ped.pedido} expedido! Abrindo WhatsApp para ${nomeEntregador}.`, 'success');
        } else {
          onNotify(res.msg, 'success');
        }
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConcluirEntrega(ped: DeliveryPedido) {
    setBusy(true);
    try {
      const res = await atualizarStatusDelivery(sessao, ped, 'ENTREGUE', ped.entregador);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await onAtualizar();
    } finally {
      setBusy(false);
    }
  }

  if (somenteCadastro) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Bike size={18} color="#38bdf8" />
              <span>🛵 Gestão de Motoboys</span>
            </h3>
            {cardMotoboyAtivo && (
              <button type="button" className="btn btn-xs" onClick={() => setCardMotoboyAtivo(null)}>
                Fechar Lista
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <button
              type="button"
              className="panel-card"
              style={{
                cursor: 'pointer',
                textAlign: 'left',
                padding: '14px 16px',
                borderColor: cardMotoboyAtivo === 'em_rota' ? '#38bdf8' : 'rgba(56, 189, 248, 0.35)',
                background: cardMotoboyAtivo === 'em_rota' ? 'rgba(56, 189, 248, 0.18)' : 'rgba(15, 23, 42, 0.55)'
              }}
              onClick={() => setCardMotoboyAtivo(cardMotoboyAtivo === 'em_rota' ? null : 'em_rota')}
            >
              <div style={{ fontWeight: 800, fontSize: 14, color: '#bae6fd' }}>
                🛵 Em Rota ({emRota.length})
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Motoboys e pedidos em entrega
              </div>
            </button>

            <button
              type="button"
              className="panel-card"
              style={{
                cursor: 'pointer',
                textAlign: 'left',
                padding: '14px 16px',
                borderColor: 'rgba(16, 185, 129, 0.4)',
                background: 'rgba(15, 23, 42, 0.55)'
              }}
              onClick={() => {
                limparFormMotoboy();
                setModalCadastroAberto(true);
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 14, color: '#6ee7b7' }}>➕ Cadastrar Motoboy</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Abrir janela de novo cadastro
              </div>
            </button>

            <button
              type="button"
              className="panel-card"
              style={{
                cursor: 'pointer',
                textAlign: 'left',
                padding: '14px 16px',
                borderColor: cardMotoboyAtivo === 'cadastrados' ? '#a78bfa' : 'rgba(167, 139, 250, 0.35)',
                background: cardMotoboyAtivo === 'cadastrados' ? 'rgba(139, 92, 246, 0.2)' : 'rgba(15, 23, 42, 0.55)'
              }}
              onClick={() => setCardMotoboyAtivo(cardMotoboyAtivo === 'cadastrados' ? null : 'cadastrados')}
            >
              <div style={{ fontWeight: 800, fontSize: 14, color: '#e9d5ff' }}>
                👥 Motoboys Cadastrados ({motoboys.length})
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Ver lista completa da equipe
              </div>
            </button>
          </div>
        </div>

        {cardMotoboyAtivo === 'em_rota' && (
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h4 style={{ fontSize: 15, color: '#38bdf8' }}>🛵 Motoboys em Rota ({emRota.length})</h4>
            {emRota.map((ped) => (
              <button
                key={ped.id}
                type="button"
                className="panel-card"
                style={{
                  cursor: 'pointer',
                  textAlign: 'left',
                  padding: 12,
                  borderColor: 'rgba(56, 189, 248, 0.35)',
                  background: 'rgba(15, 23, 42, 0.55)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8
                }}
                onClick={() => onIrParaPedidoDelivery?.(ped.id)}
              >
                <div>
                  <div style={{ fontWeight: 700, color: '#f8fafc' }}>
                    🛵 {ped.entregador || 'Motoboy'} — Pedido #{ped.pedido || ped.id} ({ped.cliente})
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    📍  {ped.endereco || '-'} • Total: {formatarMoeda(ped.total)}
                  </div>
                </div>
                <span className="badge badge-purple">Abrir no Delivery →</span>
              </button>
            ))}
            {emRota.length === 0 && (
              <div style={{ textAlign: 'center', padding: 18, color: 'var(--text-muted)' }}>
                Nenhum motoboy em rota no momento.
              </div>
            )}
          </div>
        )}

        {cardMotoboyAtivo === 'cadastrados' && (
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h4 style={{ fontSize: 15 }}>👥 Motoboys Cadastrados ({motoboys.length})</h4>
            {motoboys.length > 0 ? (
              <div className="table-wrap" style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '10px 12px', textAlign: 'left', whiteSpace: 'nowrap' }}>ID</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left' }}>Nome / Apelido</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left' }}>Veículo</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', whiteSpace: 'nowrap' }}>Placa</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', whiteSpace: 'nowrap' }}>Telefone</th>
                      <th style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {motoboys.map((m) => (
                      <tr key={m.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}><code>{m.id}</code></td>
                        <td style={{ padding: '10px 12px' }}><strong>{m.nome}</strong> {m.apelido ? `(${m.apelido})` : ''}</td>
                        <td style={{ padding: '10px 12px' }}>{m.veiculo || '-'}</td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}><code>{m.placa || '-'}</code></td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{m.telefone}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-xs"
                              title="Editar motoboy"
                              disabled={busy}
                              onClick={() => iniciarEdicaoMotoboy(m)}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-danger"
                              title="Excluir motoboy"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const r = await excluirMotoboyEmpresa(sessao, m.id);
                                  if (editMotoboyId === m.id) limparFormMotoboy();
                                  onNotify(r.msg, 'info');
                                  await onAtualizar();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: 18, color: 'var(--text-muted)' }}>
                Nenhum motoboy cadastrado ainda. Clique em "Cadastrar Motoboy".
              </div>
            )}
          </div>
        )}

        {modalCadastroAberto && (
          <div className="modal-overlay">
            <div className="panel-card" style={{ maxWidth: 480, width: '100%', borderColor: 'var(--border-accent)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h4 style={{ fontSize: 16 }}>{editMotoboyId ? '✏️ Editar Motoboy' : '🛵 Cadastrar Motoboy'}</h4>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => {
                    limparFormMotoboy();
                    setModalCadastroAberto(false);
                  }}
                >
                  <X size={14} />
                </button>
              </div>
              <form onSubmit={handleSalvarMotoboy} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="field-label">Nome *</label>
                  <input className="field-input" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Carlos Silva" required />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="field-label">Apelido</label>
                    <input className="field-input" value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="Ex: Carlão" />
                  </div>
                  <div>
                    <label className="field-label">Telefone (WhatsApp) *</label>
                    <input className="field-input" value={telefone} onChange={(e) => setTelefone(formatarTelefoneBr(e.target.value))} placeholder="(71) 99999-9999" required />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="field-label">Veículo</label>
                    <input className="field-input" value={veiculo} onChange={(e) => setVeiculo(e.target.value)} placeholder="Ex: Honda CG 160" />
                  </div>
                  <div>
                    <label className="field-label">Placa</label>
                    <input className="field-input" value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder="Ex: ABC1D23" />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      limparFormMotoboy();
                      setModalCadastroAberto(false);
                    }}
                    disabled={busy}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-success" disabled={busy}>
                    {editMotoboyId ? <><CheckCircle2 size={14} /> Salvar Alterações</> : <><Plus size={14} /> Salvar Motoboy</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="panel-card"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}
      >
        <div>
          <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bike size={19} color="#38bdf8" />
            <span>Monitor Delivery (Expedição &amp; Motoboys)</span>
          </h3>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {disponiveis.length} aguardando expedição • {emRota.length} em rota • {motoboysAtivos.length} motoboy(s) ativo(s)
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-sm ${mostrarCadastro ? 'btn-primary' : ''}`}
          onClick={() => setMostrarCadastro((v) => !v)}
        >
          <Users size={15} /> {mostrarCadastro ? 'Ocultar Motoboys' : `Cadastrar / Gerenciar Motoboys (${motoboys.length})`}
        </button>
      </div>

      {mostrarCadastro && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h4 style={{ fontSize: 15 }}>🛵 Cadastro de Motoboys (sincronizado com a aba MOTOBOYS da Planilha)</h4>
          <form onSubmit={handleSalvarMotoboy} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, alignItems: 'end' }}>
            <div>
              <label className="field-label">Nome *</label>
              <input className="field-input" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Carlos Silva" required />
            </div>
            <div>
              <label className="field-label">Apelido</label>
              <input className="field-input" value={apelido} onChange={(e) => setApelido(e.target.value)} placeholder="Ex: Carlão" />
            </div>
            <div>
              <label className="field-label">Veículo</label>
              <input className="field-input" value={veiculo} onChange={(e) => setVeiculo(e.target.value)} placeholder="Ex: Honda CG 160" />
            </div>
            <div>
              <label className="field-label">Placa</label>
              <input className="field-input" value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder="Ex: ABC1D23" />
            </div>
            <div>
              <label className="field-label">Telefone (WhatsApp) *</label>
              <input className="field-input" value={telefone} onChange={(e) => setTelefone(formatarTelefoneBr(e.target.value))} placeholder="(71) 99999-9999" required />
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="submit" className="btn btn-success" disabled={busy}>
                {editMotoboyId ? <><CheckCircle2 size={14} /> Salvar Alterações</> : <><Plus size={14} /> Salvar Motoboy</>}
              </button>
              {editMotoboyId && (
                <button type="button" className="btn" onClick={limparFormMotoboy} disabled={busy}>
                  Cancelar
                </button>
              )}
            </div>
          </form>

          {motoboys.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Nome / Apelido</th>
                    <th>Veículo</th>
                    <th>Placa</th>
                    <th>Telefone</th>
                    <th style={{ textAlign: 'right' }}>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {motoboys.map((m) => (
                    <tr key={m.id}>
                      <td><code>{m.id}</code></td>
                      <td><strong>{m.nome}</strong> {m.apelido ? `(${m.apelido})` : ''}</td>
                      <td>{m.veiculo || '-'}</td>
                      <td><code>{m.placa || '-'}</code></td>
                      <td>{m.telefone}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-xs"
                            title="Editar motoboy"
                            disabled={busy}
                            onClick={() => iniciarEdicaoMotoboy(m)}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs btn-danger"
                            title="Excluir motoboy"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const r = await excluirMotoboyEmpresa(sessao, m.id);
                                if (editMotoboyId === m.id) limparFormMotoboy();
                                onNotify(r.msg, 'info');
                                await onAtualizar();
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!somenteCadastro && (
        <div className="grid-2">
        {/* COLUNA 1: DISPONÍVEIS PARA EXPEDIÇÃO */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h4 style={{ fontSize: 15, color: '#fbbf24' }}>📦 Disponíveis para Entrega ({disponiveis.length})</h4>
          {disponiveis.map((ped) => {
            const matchMaps = String(ped.observacoes || '').match(/https?:\/\/(?:maps\.google\.com|www\.google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)\S+/i);
            return (
              <div
                key={ped.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                  background: 'rgba(15, 23, 42, 0.55)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>#{ped.pedido || ped.id} — {ped.cliente}</strong>
                  <span className="badge badge-warn">{ped.status}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  🕒 {formatarDataHoraBr(ped.data_hora)} • 💳 {ped.forma_pagamento} • Total: <strong style={{ color: '#34d399' }}>{formatarMoeda(ped.total)}</strong> (Taxa: {formatarMoeda(ped.taxa_entrega)})
                </div>
                <div style={{ fontSize: 12.5 }}>
                  <MapPin size={13} style={{ display: 'inline', marginRight: 4, color: '#38bdf8' }} />
                  {ped.endereco || 'Endereço não informado'}
                  {matchMaps?.[0] && (
                    <a href={matchMaps[0]} target="_blank" rel="noreferrer" style={{ marginLeft: 8, color: '#38bdf8', fontSize: 11.5 }}>
                      Ver Mapa
                    </a>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                  <select
                    className="field-select"
                    style={{ flex: 1, minWidth: 180 }}
                    value={motoboyPorPedido[ped.id] || ''}
                    onChange={(e) => setMotoboyPorPedido((prev) => ({ ...prev, [ped.id]: e.target.value }))}
                  >
                    <option value="">Selecione o Motoboy...</option>
                    {motoboysAtivos.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.apelido || m.nome} ({m.veiculo || 'Moto'} • {m.placa || m.telefone})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={busy}
                    onClick={() => void handleExpedir(ped)}
                  >
                    <Send size={13} /> Expedir &amp; Avisar Motoboy
                  </button>
                </div>
              </div>
            );
          })}
          {disponiveis.length === 0 && (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: 16, textAlign: 'center' }}>
              Nenhum pedido aguardando expedição.
            </div>
          )}
        </div>

        {/* COLUNA 2: EM ROTA COM MOTOBOY */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h4 style={{ fontSize: 15, color: '#38bdf8' }}>🛵 Em Rota de Entrega ({emRota.length})</h4>
          {emRota.map((ped) => (
            <div
              key={ped.id}
              style={{
                padding: 12,
                borderRadius: 10,
                border: '1px solid rgba(56, 189, 248, 0.35)',
                background: 'rgba(15, 23, 42, 0.55)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>#{ped.pedido || ped.id} — {ped.cliente}</strong>
                <span className="badge badge-purple">EM ROTA</span>
              </div>
              <div style={{ fontSize: 12.5, color: '#bae6fd' }}>
                <UserCheck size={13} style={{ display: 'inline', marginRight: 4 }} />
                Motoboy: <strong>{ped.entregador || 'Não informado'}</strong> • Taxa: {formatarMoeda(ped.taxa_entrega)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                📍  {ped.endereco || '-'} • Total: <strong>{formatarMoeda(ped.total)}</strong> ({ped.forma_pagamento})
              </div>
              <div>
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  disabled={busy}
                  onClick={() => void handleConcluirEntrega(ped)}
                >
                  <CheckCircle2 size={14} /> Confirmar Entrega
                </button>
              </div>
            </div>
          ))}
          {emRota.length === 0 && (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: 16, textAlign: 'center' }}>
              Nenhum pedido em rota no momento.
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
