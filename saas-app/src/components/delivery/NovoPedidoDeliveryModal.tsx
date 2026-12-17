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
import {
  DescontoDinheiroBox
} from '../common/DescontoDinheiroBox';
import {
  CatalogoProdutosGrid
} from '../common/CatalogoProdutosGrid';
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
    localizacaoUrl,
    setLocalizacaoUrl,
    handleCapturarGpsAtual,
    referencia,
    setReferencia,
    taxaEntrega,
    setTaxaEntrega,
    formaPgto,
    setFormaPgto,
    descontoDinheiroInput,
    setDescontoDinheiroInput,
    limiteDescontoDinheiro,
    descontoInfoDelivery,
    entregador,
    setEntregador,
    observacoes,
    setObservacoes,
    itens,
    setModalClienteAberto,
    busy,
    produtos,
    permitirEstoqueNegativo,
    handleSelecionarCliente,
    adicionarProdutoDelivery,
    alterarQtdItemDelivery,
    removerItemDelivery,
    handleCriarPedido,
    totalItens,
    totalPedido
  } = d;

  return (
    <>
      {secaoAtiva === 'novo' && (
      <div id="delivery-novo-pedido" className="pdv-layout">
        <CatalogoProdutosGrid
          titulo="⚡ Catálogo de Produtos"
          produtos={produtos}
          permitirEstoqueNegativo={permitirEstoqueNegativo}
          onAdicionarProduto={adicionarProdutoDelivery}
          buscaInputId="buscaProdutoDelivery"
          buscaPlaceholder="Digite o produto ou código..."
          actionTitlePrefix="Adicionar ao pedido:"
        />

        <div className="panel-card pdv-cart-col">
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

          {/* 3.1 LOCALIZAÇÃO / LINK GOOGLE MAPS (OPCIONAL) */}
          <div>
            <label className="field-label">Localização / Link Google Maps (opcional — vai para o motoboy)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="url"
                className="field-input"
                placeholder="Cole o link do Google Maps (ex: https://maps.app.goo.gl/...)"
                value={localizacaoUrl}
                onChange={(e) => setLocalizacaoUrl(e.target.value)}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleCapturarGpsAtual}
                title="Capturar localização GPS atual"
                style={{ whiteSpace: 'nowrap' }}
              >
                📍 Usar GPS
              </button>
            </div>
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
                onChange={(e) => {
                  const nova = e.target.value as FormaPagamento;
                  setFormaPgto(nova);
                  if (nova !== 'Dinheiro') setDescontoDinheiroInput('');
                }}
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

          {/* 5. ITENS DO PEDIDO (LANÇADOS PELO CATÁLOGO AO LADO) */}
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="field-label" style={{ marginBottom: 0 }}>
                🛒 Itens do Pedido ({itens.reduce((acc, it) => acc + it.quantidade, 0)})
              </label>
            </div>

            {itens.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '14px 8px', textAlign: 'center' }}>
                Nenhum produto adicionado.
                <br />
                Clique nos cards do catálogo ao lado para lançar no pedido.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                {itens.map((it) => (
                  <div
                    key={it.produto.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(30, 41, 59, 0.75)',
                      border: '1px solid rgba(148, 163, 184, 0.12)'
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{it.produto.nome}</div>
                      <div style={{ color: '#94a3b8', fontSize: 11 }}>
                        {formatarMoeda(it.produto.preco_venda)} x {it.quantidade} ={' '}
                        <strong style={{ color: '#34d399' }}>
                          {formatarMoeda(it.quantidade * it.produto.preco_venda)}
                        </strong>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => alterarQtdItemDelivery(it.produto.id, -1)}
                        title="Diminuir quantidade"
                      >
                        <Minus size={11} />
                      </button>
                      <span style={{ minWidth: 20, textAlign: 'center', fontWeight: 700, fontSize: 12.5 }}>
                        {it.quantidade}
                      </span>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => alterarQtdItemDelivery(it.produto.id, 1)}
                        title="Aumentar quantidade"
                      >
                        <Plus size={11} />
                      </button>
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

          <DescontoDinheiroBox
            formaPagamento={formaPgto}
            subtotalBruto={totalItens}
            descontoInput={descontoDinheiroInput}
            onDescontoInputChange={setDescontoDinheiroInput}
            limiteMaximoPct={limiteDescontoDinheiro}
            descontoValor={descontoInfoDelivery.descontoValor}
            limitadoPeloTeto={descontoInfoDelivery.limitadoPeloTeto}
          />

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
      </div>
      )}

    </>
  );
}
