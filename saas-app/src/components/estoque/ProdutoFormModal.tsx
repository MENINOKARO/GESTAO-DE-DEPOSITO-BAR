import {
  Minus,
  Plus,
  Trash2,
  X
} from 'lucide-react';
import {
  formatarMoeda
} from '../../utils/formatters';
import {
  MARGENS_RAPIDAS
} from '../../hooks/useEstoque';
import type { EstoqueState } from '../../hooks/useEstoque';
import { ProdutoDisponibilidadeField } from './ProdutoDisponibilidadeField';
import { ExcluirProdutoModal } from './ExcluirProdutoModal';

export function ProdutoFormModal({ e }: { e: EstoqueState }) {
  const {
    produtos,
    podeEditar,
    isVendedor,
    isDono,
    modalAberto,
    setModalAberto,
    modoNovo,
    editId,
    nome,
    setNome,
    categoria,
    setCategoria,
    marca,
    setMarca,
    volume,
    setVolume,
    precoVenda,
    custoMedio,
    margemPct,
    estoqueAtual,
    setEstoqueAtual,
    estoqueMinimo,
    setEstoqueMinimo,
    dataValidade,
    setDataValidade,
    ativoProduto,
    setAtivoProduto,
    disponibilidade,
    setDisponibilidade,
    deltaAjusteModal,
    setDeltaAjusteModal,
    salvando,
    categoriasExistentes,
    lucroUnitPreview,
    margemPreviewNum,
    handleCustoChange,
    handleVendaChange,
    handleMargemChange,
    aplicarMargemRapida,
    handleSalvar,
    handleSolicitarExclusaoProduto,
    excluindoProduto,
    handleAplicarAjusteSaldoModal,
    novoSaldoPreview,
    custoNum,
    carregarProdutoNoModal
  } = e;

  return (
    <>
      {modalAberto && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 600, width: '100%', maxHeight: '92vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 17 }}>
                  {modoNovo ? '✨ Cadastrar Novo Produto' : '🏷️ Gestão de Produto & Lucratividade'}
                </h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {modoNovo
                    ? 'Preencha os dados cadastrais, custos e preço de venda'
                    : 'Edição cadastral, precificação inteligente e saldo'}
                </div>
              </div>
              <button type="button" className="btn btn-xs" onClick={() => setModalAberto(false)}>
                <X size={15} />
              </button>
            </div>

            {!modoNovo && (
              <div style={{ background: 'rgba(15, 23, 42, 0.72)', padding: 10, borderRadius: 10, border: '1px solid var(--border-subtle)', marginBottom: 12 }}>
                <label className="field-label">Selecione ou Troque o Produto</label>
                <select
                  className="field-select"
                  value={editId}
                  onChange={(e) => {
                    const found = produtos.find((x) => x.id === e.target.value);
                    if (found) carregarProdutoNoModal(found);
                  }}
                >
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} — {formatarMoeda(p.preco_venda)} ({p.estoque_atual} un)
                    </option>
                  ))}
                </select>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap', fontSize: 11.5 }}>
                  <span style={{ color: 'var(--text-muted)' }}>
                    Código: <strong style={{ color: '#38bdf8' }}>{editId}</strong>
                  </span>
                  <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>
                    Estoque Atual: <strong style={{ color: '#ffffff' }}>{estoqueAtual} un</strong>
                  </span>
                  {!isVendedor && (
                    <span
                      className={`badge ${
                        lucroUnitPreview < 0 || (custoNum > 0 && margemPreviewNum < 15)
                          ? 'badge-danger'
                          : 'badge-ok'
                      }`}
                    >
                      {lucroUnitPreview < 0
                        ? 'PREJUÍZO'
                        : custoNum > 0 && margemPreviewNum < 15
                        ? 'MARGEM BAIXA'
                        : 'MARGEM OK'}
                    </span>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSalvar} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Nome do Produto *</label>
                  <input className="field-input" value={nome} onChange={(e) => setNome(e.target.value)} disabled={!podeEditar} required />
                </div>
                <div>
                  <label className="field-label">Categoria</label>
                  <input
                    list="datalistCategoriasProd"
                    className="field-input"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    disabled={!podeEditar}
                  />
                  <datalist id="datalistCategoriasProd">
                    {categoriasExistentes.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Marca</label>
                  <input className="field-input" value={marca} onChange={(e) => setMarca(e.target.value)} disabled={!podeEditar} />
                </div>
                <div>
                  <label className="field-label">Volume / Medida</label>
                  <input className="field-input" value={volume} onChange={(e) => setVolume(e.target.value)} disabled={!podeEditar} />
                </div>
              </div>

              <div style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.25)', borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#c084fc', marginBottom: 8 }}>
                  {isVendedor ? '💰 Preço de Venda' : '💰 Precificação & Lucratividade Inteligente'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: isVendedor ? '1fr' : '1fr 1fr 1fr', gap: 10 }}>
                  {!isVendedor && (
                    <>
                      <div>
                        <label className="field-label">Custo Médio (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          className="field-input"
                          value={custoMedio}
                          onChange={(e) => handleCustoChange(e.target.value)}
                          disabled={!podeEditar}
                        />
                      </div>
                      <div>
                        <label className="field-label" style={{ color: '#38bdf8' }}>Margem (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          className="field-input"
                          style={{ color: '#38bdf8', fontWeight: 700 }}
                          value={margemPct}
                          onChange={(e) => handleMargemChange(e.target.value)}
                          disabled={!podeEditar}
                        />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="field-label" style={{ color: '#34d399' }}>Preço Venda (R$) *</label>
                    <input
                      type="number"
                      step="0.01"
                      className="field-input"
                      style={{ color: '#34d399', fontWeight: 700 }}
                      value={precoVenda}
                      onChange={(e) => handleVendaChange(e.target.value)}
                      disabled={!podeEditar}
                      required
                    />
                  </div>
                </div>

                {podeEditar && (
                  <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Atalhos de Margem:</span>
                    {MARGENS_RAPIDAS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className="btn btn-xs"
                        style={{ borderColor: '#38bdf8', color: '#38bdf8', background: 'rgba(56, 189, 248, 0.14)' }}
                        onClick={() => aplicarMargemRapida(m)}
                      >
                        +{m}%
                      </button>
                    ))}
                  </div>
                )}

                {!isVendedor && (
                  <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Lucro Bruto Unitário:</span>
                    <strong style={{ color: lucroUnitPreview >= 0 ? '#34d399' : '#f87171' }}>
                      {formatarMoeda(lucroUnitPreview)}
                    </strong>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Estoque Mínimo</label>
                  <input
                    type="number"
                    min="0"
                    className="field-input"
                    value={estoqueMinimo}
                    onChange={(e) => setEstoqueMinimo(e.target.value)}
                    disabled={!podeEditar}
                  />
                </div>
                <div>
                  <label className="field-label">Data de Validade (opcional)</label>
                  <input
                    type="date"
                    className="field-input"
                    value={dataValidade}
                    onChange={(e) => setDataValidade(e.target.value)}
                    disabled={!podeEditar}
                  />
                </div>
              </div>

              <ProdutoDisponibilidadeField
                ativo={ativoProduto}
                onAtivoChange={setAtivoProduto}
                disponibilidade={disponibilidade}
                onDisponibilidadeChange={setDisponibilidade}
                disabled={!podeEditar}
              />

              {modoNovo ? (
                <div>
                  <label className="field-label">Estoque Inicial</label>
                  <input
                    type="number"
                    min="0"
                    className="field-input"
                    value={estoqueAtual}
                    onChange={(e) => setEstoqueAtual(e.target.value)}
                  />
                </div>
              ) : (
                podeEditar && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(15, 23, 42, 0.55)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    <label className="field-label">Ajuste Rápido (+ ou -) → Novo: {novoSaldoPreview} un</label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setDeltaAjusteModal(String((parseFloat(deltaAjusteModal) || 0) - 1))}
                      >
                        <Minus size={12} />
                      </button>
                      <input
                        type="number"
                        step="1"
                        className="field-input"
                        style={{ textAlign: 'center', width: 104, minWidth: 96 }}
                        value={deltaAjusteModal}
                        onChange={(e) => setDeltaAjusteModal(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setDeltaAjusteModal(String((parseFloat(deltaAjusteModal) || 0) + 1))}
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        style={{ whiteSpace: 'nowrap', padding: '8px 12px', marginLeft: 'auto' }}
                        onClick={handleAplicarAjusteSaldoModal}
                        disabled={salvando}
                      >
                        📦 Ajustar Saldo
                      </button>
                    </div>
                  </div>
                )
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
                <div>
                  {!modoNovo && isDono && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={handleSolicitarExclusaoProduto}
                      disabled={salvando || excluindoProduto}
                    >
                      <Trash2 size={14} /> Excluir Produto
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                  <button type="button" className="btn" onClick={() => setModalAberto(false)}>
                    {podeEditar ? 'Cancelar' : 'Fechar'}
                  </button>
                  {podeEditar && (
                    <button type="submit" className="btn btn-success" disabled={salvando}>
                      {salvando ? 'Salvando...' : modoNovo ? '✨ Cadastrar Produto' : '💾 Salvar Alterações'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      <ExcluirProdutoModal e={e} />
    </>
  );
}
