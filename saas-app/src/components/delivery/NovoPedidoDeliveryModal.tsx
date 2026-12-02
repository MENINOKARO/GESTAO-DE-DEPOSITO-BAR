import {
  Bike,
  Minus,
  Plus,
  Trash2,
  UserPlus
} from 'lucide-react';
import {
  formatarMoeda,
  formatarTelefoneBr,
  formatarTextoInicialMaiuscula
} from '../../utils/formatters';
import {
  NumberStepper
} from '../NumberStepper';
import type {
  FormaPagamento
} from '../../types/domain';
import type { DeliveryState } from '../../hooks/useDelivery';

export function NovoPedidoDeliveryModal({ d }: { d: DeliveryState }) {
  const {
    clientes,
    secaoAtiva,
    cliente,
    telefone,
    setTelefone,
    endereco,
    setEndereco,
    referencia,
    setReferencia,
    taxaEntrega,
    setTaxaEntrega,
    formaPgto,
    setFormaPgto,
    entregador,
    setEntregador,
    observacoes,
    setObservacoes,
    itens,
    produtoSelId,
    qtdSel,
    setQtdSel,
    unitSel,
    setUnitSel,
    setModalClienteAberto,
    isDonoOuAdmin,
    busy,
    produtosOrdenados,
    handleSelecionarCliente,
    ajustarQtdInput,
    handleSelectProdutoDelivery,
    adicionarItemLista,
    removerItemDelivery,
    handleCriarPedido,
    totalPedido
  } = d;

  return (
    <>
      {secaoAtiva === 'novo' && (
      <div id="delivery-novo-pedido" className="panel-card">
        <h3 style={{ fontSize: 16, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Bike size={18} color="#c4b5fd" />
          <span>🛵 Novo Pedido Delivery</span>
        </h3>

        <form onSubmit={handleCriarPedido} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* 1. CLIENTE (LARGURA TOTAL COM BOTÃO DE CADASTRO RÁPIDO) */}
          <div>
            <label className="field-label">Cliente *</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                list="listaClientesDelivery"
                className="field-input"
                style={{ flex: 1 }}
                placeholder="Digite ou selecione o nome do cliente..."
                value={cliente}
                onChange={(e) => handleSelecionarCliente(e.target.value)}
                required
              />
              <datalist id="listaClientesDelivery">
                {clientes.map((c) => (
                  <option key={c.id} value={c.nome} />
                ))}
              </datalist>
              <button
                type="button"
                className="btn"
                style={{ whiteSpace: 'nowrap', padding: '0 12px' }}
                onClick={() => setModalClienteAberto(true)}
                title="Cadastrar Novo Cliente"
              >
                <UserPlus size={14} color="#38bdf8" />
                <span>Novo</span>
              </button>
            </div>
          </div>

          {/* 2. TELEFONE & PONTO DE REFERÊNCIA */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 10 }}>
            <div>
              <label className="field-label">Telefone / WhatsApp</label>
              <input
                className="field-input"
                placeholder="(00) 00000-0000"
                value={telefone}
                onChange={(e) => setTelefone(formatarTelefoneBr(e.target.value))}
              />
            </div>
            <div>
              <label className="field-label">Ponto de Referência</label>
              <input
                className="field-input"
                placeholder="Ex: Próximo à praça"
                value={referencia}
                onChange={(e) => setReferencia(formatarTextoInicialMaiuscula(e.target.value))}
              />
            </div>
          </div>

          {/* 3. ENDEREÇO DE ENTREGA (LARGURA TOTAL) */}
          <div>
            <label className="field-label">Endereço de Entrega *</label>
            <input
              className="field-input"
              placeholder="Rua, Número, Bairro, Complemento..."
              value={endereco}
              onChange={(e) => setEndereco(formatarTextoInicialMaiuscula(e.target.value))}
              required
            />
          </div>

          {/* 4. TAXA, PAGAMENTO E ENTREGADOR (PROPORÇÃO EQUILIBRADA) */}
          <div style={{ display: 'grid', gridTemplateColumns: '0.75fr 1.25fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Taxa (R$)</label>
              <NumberStepper
                step={0.5}
                min={0}
                decimals={2}
                clearZeroOnFocus
                placeholder="0,00"
                value={taxaEntrega}
                onChange={setTaxaEntrega}
              />
            </div>
            <div>
              <label className="field-label">Pagamento</label>
              <select
                className="field-select"
                value={formaPgto}
                onChange={(e) => setFormaPgto(e.target.value as FormaPagamento)}
              >
                <option value="Dinheiro">💵 Dinheiro</option>
                <option value="PIX">💠 PIX</option>
                <option value="Cartão Débito">💳 Cartão Débito</option>
                <option value="Cartão Crédito">💳 Cartão Crédito</option>
                <option value="Fiado">🧾 Fiado</option>
                <option value="Outro">🏷️ Outro</option>
              </select>
            </div>
            <div>
              <label className="field-label">Entregador</label>
              <input
                className="field-input"
                placeholder="Motoboy"
                value={entregador}
                onChange={(e) => setEntregador(e.target.value)}
              />
            </div>
          </div>

          {/* 5. ADICIONAR PRODUTO AO PEDIDO (2 LINHAS LIMPAS E ALINHADAS) */}
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
              <label className="field-label" style={{ marginBottom: 0 }}>
                🛒 Adicionar Produto ao Pedido
              </label>
              <span style={{ fontSize: 10.5, color: '#94a3b8' }}>
                {isDonoOuAdmin ? 'Valor editável antes de adicionar' : '🔒 Valor fixo p/ vendedor'}
              </span>
            </div>

            {/* Linha 1: Seletor de Produto em Largura Total */}
            <select
              className="field-select"
              style={{ width: '100%' }}
              value={produtoSelId}
              onChange={(e) => handleSelectProdutoDelivery(e.target.value)}
            >
              <option value="">Selecione um produto...</option>
              {produtosOrdenados.map((p) => {
                const est = Number(p.estoque_atual) || 0;
                return (
                  <option key={p.id} value={p.id}>
                    {p.nome} ({formatarMoeda(p.preco_venda)}) {est <= 0 ? '[🚫 ESGOTADO]' : `[${est} un]`}
                  </option>
                );
              })}
            </select>

            {/* Linha 2: Stepper Qtd + Valor Unitário + Botão Adicionar */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
              <div>
                <span style={{ display: 'block', fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Quantidade
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '0 10px' }}
                    onClick={() => ajustarQtdInput(-1)}
                  >
                    <Minus size={12} />
                  </button>
                  <input
                    type="number"
                    min="1"
                    className="field-input"
                    style={{ textAlign: 'center', padding: '7px 4px' }}
                    value={qtdSel}
                    onChange={(e) => setQtdSel(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '0 10px' }}
                    onClick={() => ajustarQtdInput(1)}
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>

              <div>
                <span style={{ display: 'block', fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Valor Unit. (R$)
                </span>
                <NumberStepper
                  step={0.5}
                  min={0}
                  decimals={2}
                  placeholder="0,00"
                  value={unitSel}
                  onChange={setUnitSel}
                  readOnly={!isDonoOuAdmin}
                  disabled={!isDonoOuAdmin || !produtoSelId}
                  title={
                    isDonoOuAdmin
                      ? 'Valor unitário editável somente no momento de adicionar'
                      : 'Valor unitário'
                  }
                />
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 38, padding: '0 16px', whiteSpace: 'nowrap' }}
                onClick={adicionarItemLista}
                disabled={!produtoSelId}
              >
                <Plus size={14} /> Adicionar
              </button>
            </div>

            {itens.length > 0 && (
              <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                {itens.map((it) => (
                  <div
                    key={it.produto.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'rgba(30, 41, 59, 0.75)',
                      border: '1px solid rgba(148, 163, 184, 0.12)'
                    }}
                  >
                    <span>
                      <strong>{it.quantidade}x</strong> {it.produto.nome}{' '}
                      <span style={{ color: '#94a3b8', fontSize: 11 }}>
                        ({formatarMoeda(it.produto.preco_venda)} un)
                      </span>
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ color: '#34d399' }}>
                        {formatarMoeda(it.quantidade * it.produto.preco_venda)}
                      </strong>
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        onClick={() => removerItemDelivery(it.produto.id)}
                        title="Remover item"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6. OBSERVAÇÕES */}
          <div>
            <label className="field-label">Observações</label>
            <input
              className="field-input"
              placeholder="Troco para R$..., portão, interfonar..."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
            />
          </div>

          {/* 7. RESUMO E BOTÃO FINALIZAR */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'rgba(9, 13, 22, 0.75)',
              padding: '10px 14px',
              borderRadius: 10,
              border: '1px solid var(--border-subtle)'
            }}
          >
            <span style={{ color: 'var(--text-muted)', fontSize: 12.5, fontWeight: 700 }}>
              TOTAL DO PEDIDO:
            </span>
            <strong style={{ fontSize: 21, color: '#34d399' }}>{formatarMoeda(totalPedido)}</strong>
          </div>

          <button type="submit" className="btn btn-success" style={{ padding: '11px 16px', fontSize: 14 }} disabled={busy}>
            🛵 CRIAR PEDIDO DELIVERY
          </button>
        </form>
      </div>
      )}

    </>
  );
}
