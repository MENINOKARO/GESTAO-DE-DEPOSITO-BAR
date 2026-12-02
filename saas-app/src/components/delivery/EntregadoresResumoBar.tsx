import {
  Bike,
  X
} from 'lucide-react';
import {
  ClienteQuickModal
} from '../ClienteQuickModal';
import type { DeliveryState } from '../../hooks/useDelivery';

export function EntregadoresResumoBar({ d }: { d: DeliveryState }) {
  const {
    sessao,
    motoboys,
    onIrAba,
    onNotify,
    onAtualizar,
    secaoAtiva,
    setSecaoAtiva,
    setCliente,
    setTelefone,
    setEndereco,
    setReferencia,
    modalClienteAberto,
    setModalClienteAberto,
    pedidoDespachar,
    setPedidoDespachar,
    entregadorDespacho,
    setEntregadorDespacho,
    busy,
    pedidosPendentes,
    handleMudarStatus
  } = d;

  return (
    <>
      {/* ATALHOS RÁPIDOS DO MÓDULO DELIVERY (SOB DEMANDA) */}
      <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bike size={18} color="#c4b5fd" />
            <span>🛵 Módulo Delivery</span>
          </h3>
          {secaoAtiva && (
            <button type="button" className="btn btn-xs" onClick={() => setSecaoAtiva(null)}>
              Fechar Seção
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <button
            type="button"
            className="panel-card"
            style={{
              cursor: 'pointer',
              textAlign: 'left',
              padding: '14px 16px',
              borderColor: secaoAtiva === 'novo' ? '#8b5cf6' : 'rgba(139, 92, 246, 0.35)',
              background: secaoAtiva === 'novo' ? 'rgba(139, 92, 246, 0.22)' : 'rgba(15, 23, 42, 0.55)'
            }}
            onClick={() => setSecaoAtiva(secaoAtiva === 'novo' ? null : 'novo')}
          >
            <div style={{ fontWeight: 800, fontSize: 14, color: '#e9d5ff' }}>➕ Novo Pedido</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Lançar entrega manual</div>
          </button>

          <button
            type="button"
            className="panel-card"
            style={{
              cursor: 'pointer',
              textAlign: 'left',
              padding: '14px 16px',
              borderColor: secaoAtiva === 'fila' ? '#fbbf24' : 'rgba(251, 191, 36, 0.35)',
              background: secaoAtiva === 'fila' ? 'rgba(251, 191, 36, 0.18)' : 'rgba(15, 23, 42, 0.55)'
            }}
            onClick={() => setSecaoAtiva(secaoAtiva === 'fila' ? null : 'fila')}
          >
            <div style={{ fontWeight: 800, fontSize: 14, color: '#fde68a' }}>
              📋 Fila de Pedidos ({pedidosPendentes.length})
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Ver e gerenciar pedidos</div>
          </button>

          <button
            type="button"
            className="panel-card"
            style={{
              cursor: 'pointer',
              textAlign: 'left',
              padding: '14px 16px',
              borderColor: 'rgba(16, 185, 129, 0.35)',
              background: 'rgba(15, 23, 42, 0.55)'
            }}
            onClick={() => onIrAba?.('monitor')}
          >
            <div style={{ fontWeight: 800, fontSize: 14, color: '#6ee7b7' }}>🖥️ Monitor Preparo</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Tela da produção</div>
          </button>

          <button
            type="button"
            className="panel-card"
            style={{
              cursor: 'pointer',
              textAlign: 'left',
              padding: '14px 16px',
              borderColor: 'rgba(56, 189, 248, 0.35)',
              background: 'rgba(15, 23, 42, 0.55)'
            }}
            onClick={() => onIrAba?.('monitor_delivery')}
          >
            <div style={{ fontWeight: 800, fontSize: 14, color: '#bae6fd' }}>🛵 Monitor Delivery</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Expedição e motoboys</div>
          </button>
        </div>
      </div>

      {/* MINI-MODAL ENTREGADOR AO DESPACHAR */}
      {pedidoDespachar && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 420, width: '100%', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h4 style={{ fontSize: 16 }}>🛵 Despachar Pedido #{pedidoDespachar.pedido}</h4>
              <button type="button" className="btn btn-xs" onClick={() => setPedidoDespachar(null)}>
                <X size={14} />
              </button>
            </div>
            <label className="field-label">Selecionar Motoboy / Entregador</label>
            {motoboys.filter((m) => m.ativo).length > 0 && (
              <select
                className="field-select"
                style={{ marginBottom: 8 }}
                value={entregadorDespacho}
                onChange={(e) => setEntregadorDespacho(e.target.value)}
              >
                <option value="">-- Selecione um motoboy cadastrado --</option>
                {motoboys
                  .filter((m) => m.ativo)
                  .map((m) => (
                    <option key={m.id} value={m.apelido || m.nome}>
                      {m.apelido || m.nome} ({m.veiculo} • {m.placa})
                    </option>
                  ))}
              </select>
            )}
            <input
              className="field-input"
              placeholder="Ou digite o nome do entregador"
              value={entregadorDespacho}
              onChange={(e) => setEntregadorDespacho(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="btn" onClick={() => setPedidoDespachar(null)} disabled={busy}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleMudarStatus(pedidoDespachar, 'EM_ROTA', entregadorDespacho)}
                disabled={busy}
              >
                {busy ? 'Despachando...' : 'Confirmar Saída para Entrega'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ClienteQuickModal
        sessao={sessao}
        aberto={modalClienteAberto}
        onFechar={() => setModalClienteAberto(false)}
        onNotify={onNotify}
        onCriado={async (cli) => {
          setCliente(cli.nome);
          if (cli.telefone) setTelefone(cli.telefone);
          if (cli.endereco) setEndereco(cli.endereco);
          if (cli.observacao) setReferencia(cli.observacao);
          await onAtualizar();
        }}
      />
    </>
  );
}
