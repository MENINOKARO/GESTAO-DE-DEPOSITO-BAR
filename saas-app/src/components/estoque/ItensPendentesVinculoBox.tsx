import { Link2, Trash2 } from 'lucide-react';
import type { Produto } from '../../types/domain';
import { formatarMoeda } from '../../utils/formatters';

export interface ItemPendenteVinculoNf {
  idTemp: string;
  nomeLido: string;
  quantidade: number;
  custoUnitario: number;
  produtoSelecionadoId: string;
}

interface ItensPendentesVinculoBoxProps {
  itens: ItemPendenteVinculoNf[];
  produtos: Produto[];
  onSelecionarProduto: (idTemp: string, produtoId: string) => void;
  onVincular: (idTemp: string) => void;
  onRemover: (idTemp: string) => void;
}

export function ItensPendentesVinculoBox({
  itens,
  produtos,
  onSelecionarProduto,
  onVincular,
  onRemover
}: ItensPendentesVinculoBoxProps) {
  if (itens.length === 0) return null;

  return (
    <div
      style={{
        marginTop: 10,
        padding: 10,
        borderRadius: 10,
        background: 'rgba(245, 158, 11, 0.1)',
        border: '1px solid rgba(245, 158, 11, 0.4)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 700, color: '#fbbf24' }}>
        🔗 Itens da NF aguardando vínculo com o catálogo ({itens.length})
      </div>
      {itens.map((it) => (
        <div
          key={it.idTemp}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: 8,
            borderRadius: 8,
            background: 'rgba(15, 23, 42, 0.7)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
            <strong>{it.nomeLido}</strong>
            <span style={{ color: '#94a3b8' }}>
              {it.quantidade} un × {formatarMoeda(it.custoUnitario)}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="field-select"
              style={{ flex: 1, minWidth: 180, fontSize: 12 }}
              value={it.produtoSelecionadoId}
              onChange={(e) => onSelecionarProduto(it.idTemp, e.target.value)}
            >
              <option value="">-- Escolha o produto no catálogo --</option>
              {produtos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome} ({p.estoque_atual} un)
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-success btn-xs"
              disabled={!it.produtoSelecionadoId}
              onClick={() => onVincular(it.idTemp)}
            >
              <Link2 size={12} /> Vincular
            </button>
            <button
              type="button"
              className="btn btn-danger btn-xs"
              onClick={() => onRemover(it.idTemp)}
              title="Descartar item"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
