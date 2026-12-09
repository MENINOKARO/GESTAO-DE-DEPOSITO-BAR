import {
  DollarSign,
  Plus,
  X
} from 'lucide-react';
import {
  formatarDataBr,
  formatarMoeda
} from '../../utils/formatters';
import {
  FORMAS_PAGAMENTO_SAIDA,
  modalOverlayStyle
} from '../../hooks/useFinanceiro';
import type { FinanceiroState } from '../../hooks/useFinanceiro';
import { LeitorDocumentoBar } from '../common/LeitorDocumentoBar';

export function FinanceiroModals({ f }: { f: FinanceiroState }) {
  const {
    busy,
    modalNovaContaOpen,
    setModalNovaContaOpen,
    novaDescricao,
    setNovaDescricao,
    novoFornecedor,
    setNovoFornecedor,
    novaCategoria,
    setNovaCategoria,
    novoValorPagar,
    setNovoValorPagar,
    novoVencimento,
    setNovoVencimento,
    novaFormaPagar,
    setNovaFormaPagar,
    novoTipoDespesa,
    setNovoTipoDespesa,
    contaPagarModal,
    setContaPagarModal,
    comissoesLoteModal,
    setComissoesLoteModal,
    comprovanteDespesa,
    setComprovanteDespesa,
    formaSaidaPagamento,
    setFormaSaidaPagamento,
    handleCadastrarContaPagar,
    handleAplicarDocumentoContaPagar,
    handleSelecionarComprovanteDespesa,
    handleConfirmarPagamentoConta
  } = f;

  return (
    <>
      {modalNovaContaOpen && (
        <div className="modal-overlay">
          <div className="panel-card modal-panel-scroll" style={{ maxWidth: 540, borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={18} color="#f87171" />
                <span>Nova Conta a Pagar</span>
              </h3>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => setModalNovaContaOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <form style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={handleCadastrarContaPagar}>
              <LeitorDocumentoBar
                titulo="📲 Ler Boleto, QR Code PIX, Código de Barras ou XML"
                subtitulo="Preenche automaticamente fornecedor, valor, vencimento, categoria e forma"
                onDocumentoLido={handleAplicarDocumentoContaPagar}
                permitirXml
                ocupado={busy}
              />

              <div>
                <label className="field-label">Fornecedor / Credor *</label>
                <input
                  className="field-input"
                  required
                  placeholder="Ex.: Internet, Coelba, Aluguel Galpão"
                  value={novoFornecedor}
                  onChange={(e) => setNovoFornecedor(e.target.value)}
                />
              </div>

              <div>
                <label className="field-label">Descrição da Despesa *</label>
                <input
                  className="field-input"
                  required
                  placeholder="Ex.: Mensalidade internet, Energia elétrica"
                  value={novaDescricao}
                  onChange={(e) => setNovaDescricao(e.target.value)}
                />
              </div>

              <div className="form-grid-2">
                <div>
                  <label className="field-label">Valor (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="field-input"
                    placeholder="0,00"
                    value={novoValorPagar}
                    onChange={(e) => setNovoValorPagar(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">Vencimento *</label>
                  <input
                    type="date"
                    required
                    className="field-input"
                    value={novoVencimento}
                    onChange={(e) => setNovoVencimento(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div>
                  <label className="field-label">Categoria</label>
                  <select
                    className="field-select"
                    value={novaCategoria}
                    onChange={(e) => setNovaCategoria(e.target.value)}
                  >
                    <option value="Fornecedores">Fornecedores</option>
                    <option value="Energia / Água">Energia / Água</option>
                    <option value="Aluguel">Aluguel</option>
                    <option value="Internet / Telefone">Internet / Telefone</option>
                    <option value="Impostos">Impostos</option>
                    <option value="Frete">Frete</option>
                    <option value="Outros">Outros</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Forma Prevista</label>
                  <select
                    className="field-select"
                    value={novaFormaPagar}
                    onChange={(e) => setNovaFormaPagar(e.target.value)}
                  >
                    <option value="Boleto">Boleto</option>
                    <option value="PIX">PIX</option>
                    <option value="Transferência">Transferência</option>
                    <option value="Dinheiro">Dinheiro</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Tipo de Despesa</label>
                  <select
                    className="field-select"
                    value={novoTipoDespesa}
                    onChange={(e) => setNovoTipoDespesa(e.target.value as 'AVULSA' | 'FIXA')}
                  >
                    <option value="AVULSA">AVULSA</option>
                    <option value="FIXA">FIXA (Recorrente)</option>
                  </select>
                </div>
              </div>

              <div className="modal-actions-row" style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setModalNovaContaOpen(false)}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={busy} className="btn btn-primary">
                  {busy ? 'Salvando...' : '💾 Lançar Conta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL CONFIRMAR PAGAMENTO DE CONTA ================= */}
      {(contaPagarModal || comissoesLoteModal) && (
        <div style={modalOverlayStyle}>
          <div className="panel-card" style={{ maxWidth: 440, width: '100%', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                <DollarSign size={18} color="#34d399" />
                <span>{comissoesLoteModal ? 'Pagar Comissões Acumuladas' : 'Confirmar Pagamento'}</span>
              </h3>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => {
                  setContaPagarModal(null);
                  setComissoesLoteModal(null);
                }}
              >
                <X size={15} />
              </button>
            </div>

            <form style={{ display: 'flex', flexDirection: 'column', gap: 14 }} onSubmit={handleConfirmarPagamentoConta}>
              <div
                style={{
                  background: 'rgba(30, 41, 59, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 12
                }}
              >
                {comissoesLoteModal ? (
                  <>
                    <div style={{ fontWeight: 700, color: '#f8fafc' }}>{comissoesLoteModal.vendedor}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      {comissoesLoteModal.contas.length} comissão(ões):{' '}
                      {comissoesLoteModal.contas.map((c) => c.id).join(', ')}
                    </div>
                    <div style={{ marginTop: 8, fontSize: 22, fontWeight: 800, color: '#34d399' }}>
                      {formatarMoeda(comissoesLoteModal.total)}
                    </div>
                  </>
                ) : (
                  contaPagarModal && (
                    <>
                      <div style={{ fontWeight: 700, color: '#f8fafc' }}>{contaPagarModal.descricao}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                        Fornecedor: {contaPagarModal.fornecedor || '-'} • Vencimento:{' '}
                        {formatarDataBr(contaPagarModal.vencimento)}
                      </div>
                      <div style={{ marginTop: 8, fontSize: 22, fontWeight: 800, color: '#f87171' }}>
                        {formatarMoeda(contaPagarModal.valor)}
                      </div>
                    </>
                  )
                )}
              </div>

              <div>
                <label className="field-label">Forma de Saída no Caixa</label>
                <select
                  className="field-select"
                  value={formaSaidaPagamento}
                  onChange={(e) => setFormaSaidaPagamento(e.target.value)}
                >
                  {FORMAS_PAGAMENTO_SAIDA.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(15, 23, 42, 0.65)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}
              >
                <label className="field-label" style={{ marginBottom: 0 }}>
                  Comprovante de Pagamento (Pasta Despesas)
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <label className="btn btn-xs btn-primary" style={{ cursor: 'pointer' }}>
                    📁 Buscar no Dispositivo
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      style={{ display: 'none' }}
                      onChange={(e) => handleSelecionarComprovanteDespesa(e.target.files?.[0])}
                    />
                  </label>
                  <label className="btn btn-xs btn-success" style={{ cursor: 'pointer' }}>
                    📷 Tirar Foto
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: 'none' }}
                      onChange={(e) => handleSelecionarComprovanteDespesa(e.target.files?.[0])}
                    />
                  </label>
                </div>
                {comprovanteDespesa && (
                  <div style={{ fontSize: 12, color: '#34d399', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span>📎 {comprovanteDespesa.fileName}</span>
                    <button
                      type="button"
                      className="btn btn-xs btn-danger"
                      onClick={() => setComprovanteDespesa(null)}
                    >
                      Remover
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setContaPagarModal(null);
                    setComissoesLoteModal(null);
                  }}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={busy} className="btn btn-success">
                  {busy ? 'Processando...' : '✅ Confirmar Pagamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </>
  );
}
