import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { EstoqueState } from '../../hooks/useEstoque';

export function ExcluirProdutoModal({ e }: { e: EstoqueState }) {
  const {
    modalExclusaoProduto,
    setModalExclusaoProduto,
    excluindoProduto,
    handleConfirmarExclusaoProduto
  } = e;

  if (!modalExclusaoProduto) return null;

  const { produto, avaliacao } = modalExclusaoProduto;

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }}>
      <div
        className="panel-card"
        style={{
          maxWidth: 460,
          width: '100%',
          borderColor: avaliacao.permitido ? 'rgba(248, 113, 113, 0.55)' : 'rgba(251, 191, 36, 0.65)'
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid var(--border-subtle)',
            paddingBottom: 10,
            marginBottom: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {avaliacao.permitido ? (
              <Trash2 size={18} color="#f87171" />
            ) : (
              <AlertTriangle size={18} color="#fbbf24" />
            )}
            <h3 style={{ fontSize: 16 }}>
              {avaliacao.permitido ? 'Confirmar Exclusão de Produto' : 'Atenção: Produto com Estoque'}
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => setModalExclusaoProduto(null)}
            disabled={excluindoProduto}
          >
            <X size={15} />
          </button>
        </div>

        {!avaliacao.permitido ? (
          <div style={{ display: 'grid', gap: 10, fontSize: 13.5, lineHeight: 1.5 }}>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(251, 191, 36, 0.12)',
                border: '1px solid rgba(251, 191, 36, 0.4)',
                color: '#fde68a'
              }}
            >
              O produto <strong>{produto.nome}</strong> ainda possui{' '}
              <strong>{avaliacao.estoqueAtual} unidade(s)</strong> em estoque e não está vencido.
            </div>
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              Por segurança, a exclusão só é permitida quando o estoque está <strong>zerado (0 un)</strong> ou quando o produto está <strong>vencido</strong>.
            </p>
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              Caso queira removê-lo, utilize o <strong>Ajuste Rápido</strong> para zerar o saldo antes de excluir.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setModalExclusaoProduto(null)}
              >
                Entendi
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10, fontSize: 13.5, lineHeight: 1.5 }}>
            <p style={{ margin: 0 }}>
              Deseja excluir definitivamente o produto <strong>{produto.nome}</strong> ({produto.id})?
            </p>
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                background: 'rgba(248, 113, 113, 0.1)',
                border: '1px solid rgba(248, 113, 113, 0.35)',
                fontSize: 12.5,
                color: '#fecaca'
              }}
            >
              Motivo liberado:{' '}
              <strong>{avaliacao.zerado ? 'Estoque zerado (0 un)' : 'Produto com validade vencida'}</strong>. Esta ação não pode ser desfeita.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setModalExclusaoProduto(null)}
                disabled={excluindoProduto}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmarExclusaoProduto}
                disabled={excluindoProduto}
              >
                {excluindoProduto ? 'Excluindo...' : '🗑️ Confirmar Exclusão'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
