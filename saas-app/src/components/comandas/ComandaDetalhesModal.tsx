import { useState } from 'react';
import {
  CheckCircle2,
  Minus,
  Pencil,
  Plus,
  Trash2,
  X
} from 'lucide-react';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import type { ComandasState } from '../../hooks/useComandas';

export function ComandaDetalhesModal({ cm }: { cm: ComandasState }) {
  const [editandoMesa, setEditandoMesa] = useState(false);
  const [novaMesaInput, setNovaMesaInput] = useState('');
  const [digitandoOutraMesa, setDigitandoOutraMesa] = useState(false);

  const {
    busy,
    setComandaDetalhesId,
    secaoAddAberta,
    setSecaoAddAberta,
    prodAddId,
    qtdAdd,
    setQtdAdd,
    setItemEstornar,
    isDonoOuAdmin,
    mesasUnidade,
    mapaMesasOcupadas,
    produtosOrdenados,
    obterSaldoComanda,
    obterPagamentosComanda,
    handleSelectProdutoAdd,
    handleConfirmarAddItem,
    handleTrocarMesaComanda,
    acionarEncerramentoCard,
    comandaDetalhes,
    subtotalAddPreview
  } = cm;

  return (
    <>
      {/* MODAL DETALHES DA COMANDA */}
      {comandaDetalhes && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 640, width: '100%', maxHeight: '92vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
              <h3 style={{ fontSize: 17, color: '#fbbf24' }}>
                🧾 Comanda #{comandaDetalhes.pedido}
              </h3>
              <button type="button" className="btn btn-xs" onClick={() => setComandaDetalhesId(null)}>
                <X size={15} />
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                background: 'rgba(15, 23, 42, 0.65)',
                padding: '10px 14px',
                borderRadius: 10,
                border: '1px solid var(--border-subtle)',
                marginTop: 12,
                fontSize: 13
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>
                      🪑 Mesa:{' '}
                      <strong style={{ color: '#c4b5fd' }}>
                        {comandaDetalhes.mesa ? comandaDetalhes.mesa : 'Sem mesa (Balcão)'}
                      </strong>
                    </span>
                    {!editandoMesa && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => {
                          setNovaMesaInput(comandaDetalhes.mesa || '');
                          setDigitandoOutraMesa(mesasUnidade.length === 0);
                          setEditandoMesa(true);
                        }}
                        disabled={busy}
                        title="Alterar apenas a mesa mantendo o cliente intacto"
                      >
                        <Pencil size={12} /> Trocar Mesa
                      </button>
                    )}
                  </div>
                  <span>
                    👤 Cliente: <strong style={{ color: '#f8fafc' }}>{comandaDetalhes.cliente}</strong>
                  </span>
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  🕒 {formatarDataHoraBr(comandaDetalhes.data_abertura)}
                </div>
              </div>

              {editandoMesa && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {mesasUnidade.length > 0 && !digitandoOutraMesa ? (
                    <select
                      className="field-select"
                      style={{ flex: 1, minWidth: 210 }}
                      value={novaMesaInput}
                      disabled={busy}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__OUTRA__') {
                          setNovaMesaInput('');
                          setDigitandoOutraMesa(true);
                        } else {
                          setNovaMesaInput(val);
                        }
                      }}
                    >
                      <option value={comandaDetalhes.mesa || ''}>
                        📍 Mesa atual: {comandaDetalhes.mesa || 'Sem mesa (Balcão)'}
                      </option>
                      {mesasUnidade
                        .filter((m) => {
                          const atual = String(comandaDetalhes.mesa || '').trim().toLowerCase();
                          if (m.toLowerCase() === atual) return false;
                          const ocupada = mapaMesasOcupadas.get(m.toLowerCase());
                          return !ocupada || ocupada.id === comandaDetalhes.id;
                        })
                        .map((m) => (
                          <option key={m} value={m}>
                            🟢 {m} — Livre
                          </option>
                        ))}
                      {comandaDetalhes.mesa && (
                        <option value="">🪑 Liberar mesa (Mover para Balcão)</option>
                      )}
                      <option value="__OUTRA__">✏️ Digitar outra mesa...</option>
                    </select>
                  ) : (
                    <input
                      className="field-input"
                      style={{ flex: 1, minWidth: 180 }}
                      placeholder="Digite a nova mesa livre (ou vazio para Balcão)"
                      value={novaMesaInput}
                      onChange={(e) => setNovaMesaInput(e.target.value)}
                      disabled={busy}
                      autoFocus
                    />
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    disabled={busy || novaMesaInput.trim() === String(comandaDetalhes.mesa || '').trim()}
                    onClick={() => {
                      void handleTrocarMesaComanda(comandaDetalhes, novaMesaInput).then((ok) => {
                        if (ok) {
                          setEditandoMesa(false);
                          setDigitandoOutraMesa(false);
                        }
                      });
                    }}
                  >
                    Salvar Mesa
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={busy}
                    onClick={() => {
                      setEditandoMesa(false);
                      setDigitandoOutraMesa(false);
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>

            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  🛒 Itens Consumidos ({comandaDetalhes.itens.length})
                </span>
                {isDonoOuAdmin && (
                  <span className="badge badge-warn">👑 Modo Dono: Exclusão &amp; Estorno Ativos</span>
                )}
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Produto</th>
                      <th>Qtd</th>
                      <th>Unitário</th>
                      <th>Total</th>
                      {isDonoOuAdmin && <th>Estorno</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {comandaDetalhes.itens.map((it) => (
                      <tr key={it.id}>
                        <td style={{ fontWeight: 600 }}>{it.produto_nome}</td>
                        <td style={{ color: '#38bdf8', fontWeight: 700 }}>{it.quantidade}x</td>
                        <td>{formatarMoeda(it.preco_unitario)}</td>
                        <td style={{ color: '#34d399', fontWeight: 700 }}>{formatarMoeda(it.subtotal)}</td>
                        {isDonoOuAdmin && (
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger btn-xs"
                              onClick={() => setItemEstornar({ comanda: comandaDetalhes, item: it })}
                              disabled={busy}
                              title={`Estornar ${it.quantidade}x ${it.produto_nome} ao estoque`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {comandaDetalhes.itens.length === 0 && (
                      <tr>
                        <td colSpan={isDonoOuAdmin ? 5 : 4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                          Nenhum item discriminado nesta comanda.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'rgba(16, 185, 129, 0.1)',
                padding: '12px 16px',
                borderRadius: 10,
                border: '1px solid rgba(16, 185, 129, 0.35)',
                marginTop: 12
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Total Consumido: {formatarMoeda(comandaDetalhes.total)} • Pago:{' '}
                  {formatarMoeda(comandaDetalhes.pago)}
                </div>
                <strong style={{ fontSize: 13 }}>SALDO DA COMANDA:</strong>
              </div>
              <strong style={{ fontSize: 21, color: '#34d399' }}>
                {formatarMoeda(obterSaldoComanda(comandaDetalhes))}
              </strong>
            </div>

            {obterPagamentosComanda(comandaDetalhes).length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  padding: '10px 12px'
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#38bdf8', marginBottom: 6, textTransform: 'uppercase' }}>
                  💵 Pagamentos &amp; Abatimentos Já Registrados ({obterPagamentosComanda(comandaDetalhes).length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {obterPagamentosComanda(comandaDetalhes).map((pg) => (
                    <div
                      key={pg.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12,
                        paddingBottom: 4,
                        borderBottom: '1px solid rgba(148,163,184,0.08)'
                      }}
                    >
                      <span style={{ color: '#cbd5e1' }}>
                        <span className="badge badge-purple" style={{ marginRight: 6 }}>
                          {pg.forma_pagamento || 'Dinheiro'}
                        </span>
                        <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                          {formatarDataHoraBr(pg.data_hora)}
                        </span>
                      </span>
                      <strong style={{ color: '#34d399' }}>{formatarMoeda(pg.valor)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SEÇÃO EXPANSÍVEL: LANÇAR MAIS PRODUTOS */}
            <div
              style={{
                marginTop: 12,
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: '10px 14px',
                background: 'rgba(30, 41, 59, 0.45)'
              }}
            >
              <button
                type="button"
                onClick={() => setSecaoAddAberta((prev) => !prev)}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  color: '#fbbf24',
                  fontWeight: 700,
                  fontSize: 13
                }}
              >
                <span>➕ Lançar Mais Produtos nesta Comanda</span>
                <span>{secaoAddAberta ? '▲' : '▼'}</span>
              </button>

              {secaoAddAberta && (
                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label className="field-label">Selecione o Produto</label>
                    <select
                      className="field-select"
                      value={prodAddId}
                      onChange={(e) => handleSelectProdutoAdd(e.target.value)}
                    >
                      <option value="">Selecione um produto...</option>
                      {produtosOrdenados.map((p) => {
                        const est = Number(p.estoque_atual) || 0;
                        return (
                          <option key={p.id} value={p.id}>
                            {p.nome} — {formatarMoeda(p.preco_venda)}{' '}
                            {est <= 0 ? '[🚫 ESGOTADO]' : `(${est} un)`}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="field-label">Quantidade</label>
                    <div style={{ display: 'flex', gap: 4, maxWidth: 220 }}>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setQtdAdd((q) => Math.max(1, q - 1))}
                      >
                        <Minus size={12} />
                      </button>
                      <input
                        type="number"
                        min="1"
                        className="field-input"
                        style={{ textAlign: 'center' }}
                        value={qtdAdd}
                        onChange={(e) => setQtdAdd(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      />
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setQtdAdd((q) => q + 1)}
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      background: 'rgba(15, 23, 42, 0.7)',
                      padding: '8px 12px',
                      borderRadius: 8
                    }}
                  >
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Subtotal do Lançamento:</span>
                    <strong style={{ color: '#34d399', fontSize: 16 }}>
                      {formatarMoeda(subtotalAddPreview)}
                    </strong>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleConfirmarAddItem}
                      disabled={busy || !prodAddId}
                    >
                      <Plus size={14} /> Confirmar Lançamento
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <button type="button" className="btn" onClick={() => setComandaDetalhesId(null)}>
                ✕ Fechar Janela
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => acionarEncerramentoCard(comandaDetalhes)}
              >
                <CheckCircle2 size={15} />
                <span>
                  {obterSaldoComanda(comandaDetalhes) <= 0.009
                    ? 'Encerrar & Arquivar Comanda'
                    : 'Fechar & Receber Comanda'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
}
