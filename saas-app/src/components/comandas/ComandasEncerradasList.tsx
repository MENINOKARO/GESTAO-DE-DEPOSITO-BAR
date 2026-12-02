import {
  Printer,
  X
} from 'lucide-react';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import {
  imprimirCupomTermicoComanda
} from '../../services/thermalPrintService';
import {
  ClienteQuickModal
} from '../ClienteQuickModal';
import type { ComandasState } from '../../hooks/useComandas';

export function ComandasEncerradasList({ cm }: { cm: ComandasState }) {
  const {
    sessao,
    empresa,
    onNotify,
    onAtualizar,
    setClienteNovo,
    modalClienteAberto,
    setModalClienteAberto,
    busy,
    itemEstornar,
    setItemEstornar,
    comandaEncerrarZerada,
    setComandaEncerrarZerada,
    comandaEncerradaVisualizar,
    setComandaEncerradaVisualizar,
    promptImprimirComanda,
    setPromptImprimirComanda,
    handleConfirmarEstornoItem,
    handleConfirmarEncerrarZerada
  } = cm;

  return (
    <>
      {/* MODAL VISUALIZAR ITENS DE COMANDA ENCERRADA (SOMENTE LEITURA) */}
      {comandaEncerradaVisualizar && (
        <div
          className="modal-overlay"
          style={{ zIndex: 115 }}
          onClick={() => setComandaEncerradaVisualizar(null)}
        >
          <div
            className="panel-card"
            style={{ maxWidth: 560, width: '100%', maxHeight: '88vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ fontSize: 17 }}>
                  🧾 Comanda #{comandaEncerradaVisualizar.pedido} — {comandaEncerradaVisualizar.cliente}
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Encerrada em {formatarDataHoraBr(comandaEncerradaVisualizar.data_fechamento || comandaEncerradaVisualizar.data_abertura)} • Visualização
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-xs"
                onClick={() => setComandaEncerradaVisualizar(null)}
              >
                <X size={15} /> Fechar
              </button>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th>Qtd</th>
                    <th>Unit.</th>
                    <th>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {(comandaEncerradaVisualizar.itens || []).map((it) => (
                    <tr key={it.id}>
                      <td>{it.produto_nome}</td>
                      <td>{it.quantidade}</td>
                      <td>{formatarMoeda(it.preco_unitario)}</td>
                      <td style={{ fontWeight: 700, color: '#34d399' }}>{formatarMoeda(it.subtotal)}</td>
                    </tr>
                  ))}
                  {(comandaEncerradaVisualizar.itens || []).length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        Nenhum item discriminado nesta comanda.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <span className="badge badge-ok">{comandaEncerradaVisualizar.status}</span>
              <strong style={{ fontSize: 18, color: '#34d399' }}>
                Total: {formatarMoeda(comandaEncerradaVisualizar.total)}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PERGUNTAR SE DESEJA IMPRIMIR COMPROVANTE DA COMANDA */}
      {promptImprimirComanda && (
        <div className="modal-overlay" style={{ zIndex: 120 }}>
          <div className="panel-card" style={{ maxWidth: 420, width: '100%', borderColor: 'var(--border-accent)' }}>
            <h4 style={{ fontSize: 16, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Printer size={18} color="#c4b5fd" />
              <span>Imprimir Comprovante?</span>
            </h4>
            <p style={{ fontSize: 13, color: '#cbd5e1', marginBottom: 14, lineHeight: 1.45 }}>
              Pagamento da Comanda <strong>#{promptImprimirComanda.pedido}</strong> ({promptImprimirComanda.cliente}) —{' '}
              <strong style={{ color: '#34d399' }}>{formatarMoeda(promptImprimirComanda.valorPagoAgora)}</strong> registrado.
              Deseja imprimir o comprovante desta transação?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setPromptImprimirComanda(null)}
              >
                Agora não
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const dados = promptImprimirComanda;
                  setPromptImprimirComanda(null);
                  imprimirCupomTermicoComanda(dados, empresa);
                }}
              >
                <Printer size={14} /> Imprimir Comprovante
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR ESTORNO DE ITEM (DONO/ADMIN) */}
      {itemEstornar && (
        <div className="modal-overlay" style={{ zIndex: 110 }}>
          <div className="panel-card" style={{ maxWidth: 420, width: '100%', borderColor: 'var(--border-accent)' }}>
            <h4 style={{ fontSize: 16, marginBottom: 10 }}>
              🗑️ Estornar Item da Comanda #{itemEstornar.comanda.pedido}
            </h4>
            <p style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5, marginBottom: 16 }}>
              Deseja remover <strong>{itemEstornar.item.quantidade}x {itemEstornar.item.produto_nome}</strong> (
              {formatarMoeda(itemEstornar.item.subtotal)}) e devolver{' '}
              <strong style={{ color: '#34d399' }}>{itemEstornar.item.quantidade} un</strong> ao estoque?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setItemEstornar(null)} disabled={busy}>
                Cancelar
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmarEstornoItem} disabled={busy}>
                {busy ? 'Estornando...' : 'Sim, Estornar & Devolver'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR ENCERRAMENTO DE COMANDA ZERADA / QUITADA */}
      {comandaEncerrarZerada && (
        <div className="modal-overlay" style={{ zIndex: 110 }}>
          <div className="panel-card" style={{ maxWidth: 420, width: '100%', borderColor: 'var(--border-accent)' }}>
            <h4 style={{ fontSize: 16, marginBottom: 10 }}>
              ✅ Encerrar Comanda #{comandaEncerrarZerada.pedido}
            </h4>
            <p style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5, marginBottom: 16 }}>
              Esta comanda está com saldo <strong>R$ 0,00</strong> (quitada/sem débitos). Deseja encerrar e arquivar agora?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setComandaEncerrarZerada(null)} disabled={busy}>
                Cancelar
              </button>
              <button type="button" className="btn btn-success" onClick={handleConfirmarEncerrarZerada} disabled={busy}>
                {busy ? 'Encerrando...' : 'Sim, Encerrar Comanda'}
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
          setClienteNovo(cli.nome);
          await onAtualizar();
        }}
      />
    </>
  );
}
