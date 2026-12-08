import {
  AlertTriangle,
  Camera,
  FolderOpen,
  Plus,
  QrCode,
  Trash2,
  X
} from 'lucide-react';
import {
  formatarMoeda
} from '../../utils/formatters';
import type { EstoqueState } from '../../hooks/useEstoque';
import { CompraConversaoBox } from './CompraConversaoBox';

export function EntradaNotaFiscalModal({ e }: { e: EstoqueState }) {
  const {
    sessao,
    produtos,
    modalCompraAberto,
    setModalCompraAberto,
    compraFornecedor,
    setCompraFornecedor,
    compraFormaPgto,
    setCompraFormaPgto,
    compraVencimento,
    setCompraVencimento,
    compraObs,
    setCompraObs,
    compraProdId,
    compraQtd,
    handleCompraQtdChange,
    compraCustoUnit,
    setCompraCustoUnit,
    compraUsarConversao,
    setCompraUsarConversao,
    compraFatorRendimento,
    handleCompraFatorRendimentoChange,
    compraRendimentoTotal,
    handleCompraRendimentoTotalChange,
    compraItens,
    setCompraItens,
    salvandoCompra,
    nfArquivo,
    setNfArquivo,
    analisandoNf,
    confirmarSemNf,
    setConfirmarSemNf,
    scannerAberto,
    cameraModo,
    scannerMsg,
    videoRef,
    fallbackFotoRef,
    compraIsPrazo,
    fecharScannerCamera,
    handleSelecionarArquivoNf,
    abrirCameraParaFoto,
    capturarFotoDaCamera,
    abrirScannerQrOuBarras,
    handleSelecionarProdCompra,
    handleAdicionarItemCompra,
    handleConfirmarCompra,
    totalCompraModal,
    executarEnvioCompra
  } = e;

  return (
    <>
      {modalCompraAberto && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 660, width: '100%', maxHeight: '92vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 17 }}>🛒 Registrar Compra / Entrada de Estoque</h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Atualiza Estoque, Custo Médio, Margem, Caixa / Contas a Pagar e Planilha automaticamente
                </div>
              </div>
              <button type="button" className="btn btn-xs" onClick={() => setModalCompraAberto(false)}>
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleConfirmarCompra} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* BLOCO DE ANEXO DA NOTA FISCAL & LEITURA AUTOMÁTICA */}
              <div style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.3)', borderRadius: 12, padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <div>
                    <strong style={{ fontSize: 12.5, color: '#c084fc' }}>
                      📄 Nota Fiscal &amp; Leitura Automática (Foto, Arquivo, QR Code / Código de Barras)
                    </strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Lê automaticamente fornecedor, pagamento, chave 44 dígitos e itens da nota
                    </div>
                  </div>
                  {nfArquivo && (
                    <span className="badge badge-ok">
                      📎 {nfArquivo.fileName}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <input
                    ref={fallbackFotoRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleSelecionarArquivoNf}
                    disabled={analisandoNf}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    style={{ cursor: analisandoNf ? 'wait' : 'pointer', padding: '7px 11px' }}
                    disabled={analisandoNf}
                    onClick={scannerAberto && cameraModo === 'FOTO' ? fecharScannerCamera : () => void abrirCameraParaFoto()}
                  >
                    <Camera size={14} />
                    <span>{analisandoNf ? 'Lendo...' : scannerAberto && cameraModo === 'FOTO' ? 'Fechar Câmera' : '📷 Tirar Foto'}</span>
                  </button>

                  <label className="btn btn-xs" style={{ cursor: analisandoNf ? 'wait' : 'pointer', padding: '7px 11px' }}>
                    <FolderOpen size={14} />
                    <span>📁 Buscar Arquivo (Foto/PDF)</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleSelecionarArquivoNf}
                      disabled={analisandoNf}
                      style={{ display: 'none' }}
                    />
                  </label>

                  <button
                    type="button"
                    className="btn btn-xs"
                    style={{ padding: '7px 11px', borderColor: '#38bdf8', color: '#38bdf8' }}
                    onClick={scannerAberto && cameraModo === 'SCANNER' ? fecharScannerCamera : () => void abrirScannerQrOuBarras()}
                  >
                    <QrCode size={14} />
                    <span>{scannerAberto && cameraModo === 'SCANNER' ? 'Fechar Câmera' : '📲 Ler QR / Código de Barras'}</span>
                  </button>

                  {nfArquivo && (
                    <button
                      type="button"
                      className="btn btn-danger btn-xs"
                      style={{ padding: '7px 10px' }}
                      onClick={() => setNfArquivo(null)}
                    >
                      <X size={13} /> Remover Anexo
                    </button>
                  )}
                </div>

                {scannerAberto && (
                  <div style={{ marginTop: 10, background: '#020617', borderRadius: 10, padding: 8, textAlign: 'center' }}>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      style={{ width: '100%', maxHeight: 220, borderRadius: 8, objectFit: 'cover' }}
                    />
                    <div style={{ fontSize: 11.5, color: '#38bdf8', marginTop: 6 }}>{scannerMsg}</div>
                    {cameraModo === 'FOTO' && (
                      <div style={{ marginTop: 8, display: 'flex', gap: 8, justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-success btn-xs"
                          style={{ padding: '7px 14px' }}
                          onClick={() => void capturarFotoDaCamera()}
                        >
                          📸 Capturar Foto
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => fallbackFotoRef.current?.click()}
                        >
                          📁 Escolher Imagem
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {nfArquivo?.previewUrl && (
                  <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={nfArquivo.previewUrl}
                      alt="Prévia NF"
                      style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-subtle)' }}
                    />
                    <div style={{ fontSize: 11.5, color: '#34d399' }}>
                      {analisandoNf ? '🤖 Extraindo itens e valores da nota...' : '✅ Nota pronta para envio automático ao Drive'}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: compraIsPrazo ? '1.5fr 1fr 0.9fr' : '1.5fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label">Fornecedor *</label>
                  <input
                    className="field-input"
                    placeholder="Ex: Ambev, Distribuidora..."
                    value={compraFornecedor}
                    onChange={(e) => setCompraFornecedor(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="field-label">Forma de Pagamento *</label>
                  <select
                    className="field-select"
                    value={compraFormaPgto}
                    onChange={(e) => setCompraFormaPgto(e.target.value)}
                  >
                    <option value="Dinheiro">💵 Dinheiro (Sai do Caixa)</option>
                    <option value="PIX">⚡ PIX (Sai do Caixa)</option>
                    <option value="Cartão Débito">💳 Cartão Débito</option>
                    <option value="Cartão Crédito">💳 Cartão Crédito</option>
                    <option value="Boleto">🧾 Boleto (Gera Conta a Pagar)</option>
                    <option value="Consignado">🤝 Consignado (Gera Conta a Pagar)</option>
                    <option value="A Prazo">📅 A Prazo (Gera Conta a Pagar)</option>
                  </select>
                </div>
                {compraIsPrazo && (
                  <div>
                    <label className="field-label">Vencimento *</label>
                    <input
                      type="date"
                      className="field-input"
                      value={compraVencimento}
                      onChange={(e) => setCompraVencimento(e.target.value)}
                      required
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="field-label">Observação / Nota Fiscal (opcional)</label>
                <input
                  className="field-input"
                  placeholder="Ex: NF 12345, entrega manhã..."
                  value={compraObs}
                  onChange={(e) => setCompraObs(e.target.value)}
                />
              </div>

              <div style={{ background: 'rgba(15, 23, 42, 0.72)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#c084fc', marginBottom: 8 }}>
                  📦 Adicionar Produtos à Compra
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 0.8fr 1fr auto', gap: 8, alignItems: 'end' }}>
                  <div>
                    <label className="field-label">Produto</label>
                    <select
                      className="field-select"
                      value={compraProdId}
                      onChange={(e) => handleSelecionarProdCompra(e.target.value)}
                    >
                      {produtos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome} ({p.estoque_atual} un)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">{compraUsarConversao ? 'Qtd Comprada' : 'Qtd'}</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      className="field-input"
                      placeholder="0"
                      value={compraQtd}
                      onChange={(e) => handleCompraQtdChange(e.target.value.replace(/[^0-9.,]/g, ''))}
                    />
                  </div>
                  <div>
                    <label className="field-label">{compraUsarConversao ? 'Custo Compra (R$)' : 'Custo Unit. (R$)'}</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      className="field-input"
                      placeholder="0,00"
                      value={compraCustoUnit}
                      onChange={(e) => setCompraCustoUnit(e.target.value.replace(/[^0-9.,]/g, ''))}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ height: 38 }}
                    onClick={handleAdicionarItemCompra}
                  >
                    <Plus size={14} /> Add
                  </button>
                </div>

                <CompraConversaoBox
                  usarConversao={compraUsarConversao}
                  onUsarConversaoChange={setCompraUsarConversao}
                  compraQtd={compraQtd}
                  compraCustoUnit={compraCustoUnit}
                  fatorRendimento={compraFatorRendimento}
                  onFatorRendimentoChange={handleCompraFatorRendimentoChange}
                  rendimentoTotal={compraRendimentoTotal}
                  onRendimentoTotalChange={handleCompraRendimentoTotalChange}
                />

                {compraItens.length > 0 && (
                  <div className="table-wrap" style={{ marginTop: 12 }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Produto</th>
                          <th>Qtd</th>
                          <th>Custo Unit.</th>
                          <th>Subtotal</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {compraItens.map((it) => (
                          <tr key={it.produto.id}>
                            <td>
                              <strong>{it.produto.nome}</strong>
                              {it.resumoConversao && (
                                <div style={{ fontSize: 11, color: '#38bdf8' }}>{it.resumoConversao}</div>
                              )}
                            </td>
                            <td>{it.quantidade} un</td>
                            <td>{formatarMoeda(it.custoUnitario)}</td>
                            <td style={{ color: '#34d399', fontWeight: 700 }}>
                              {formatarMoeda(it.quantidade * it.custoUnitario)}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="btn btn-danger btn-xs"
                                onClick={() =>
                                  setCompraItens((prev) => prev.filter((x) => x.produto.id !== it.produto.id))
                                }
                              >
                                <Trash2 size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid rgba(16, 185, 129, 0.3)'
                }}
              >
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {compraIsPrazo
                    ? '💳 Gerará Conta a Pagar (sem saída imediata do Caixa)'
                    : '💵 Lançará saída imediata no Caixa'}
                </span>
                <strong style={{ fontSize: 18, color: '#34d399' }}>
                  Total: {formatarMoeda(totalCompraModal)}
                </strong>
              </div>

              {confirmarSemNf && !nfArquivo && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: 'rgba(245, 158, 11, 0.16)',
                    border: '1px solid #f59e0b',
                    color: '#fde68a',
                    fontSize: 12.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#fbbf24' }}>
                    <AlertTriangle size={16} />
                    <span>Atenção: Nenhuma Nota Fiscal foi anexada a esta compra!</span>
                  </div>
                  <span>
                    É necessário anexar a Nota Fiscal. Caso continue sem anexo agora você poderá anexar a nota depois em &quot;Notas / Compras&quot;.
                    {sessao.usuario.perfil === 'GERENTE' && ' (O Dono também será notificado no Telegram.)'}
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-xs" onClick={() => setConfirmarSemNf(false)}>
                      Voltar e Anexar NF
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      style={{ background: '#d97706', borderColor: '#b45309', color: '#ffffff' }}
                      disabled={salvandoCompra}
                      onClick={() => void executarEnvioCompra()}
                    >
                      {salvandoCompra ? 'Salvando...' : 'Continuar sem NF (Anexar Depois)'}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    fecharScannerCamera();
                    setModalCompraAberto(false);
                  }}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-success" disabled={salvandoCompra || analisandoNf || compraItens.length === 0}>
                  {salvandoCompra ? 'Registrando...' : '✅ Confirmar & Lançar Compra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </>
  );
}
