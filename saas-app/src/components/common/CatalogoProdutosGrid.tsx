import { useMemo, useState, type Ref } from 'react';
import { Search } from 'lucide-react';
import type { Produto } from '../../types/domain';
import { formatarMoeda } from '../../utils/formatters';
import { descreverDisponibilidadeProduto, isProdutoDisponivelHoje } from '../../utils/produtoDisponibilidade';

interface CatalogoProdutosGridProps {
  titulo?: string;
  produtos: Produto[];
  permitirEstoqueNegativo: boolean;
  onAdicionarProduto: (produto: Produto) => void;
  busca?: string;
  onBuscaChange?: (valor: string) => void;
  buscaInputId?: string;
  buscaPlaceholder?: string;
  buscaInputRef?: Ref<HTMLInputElement>;
  className?: string;
  actionTitlePrefix?: string;
}

/**
 * Grade reutilizável de catálogo de produtos com busca e filtro por categoria (padrão PDV).
 */
export function CatalogoProdutosGrid({
  titulo = '⚡ Catálogo de Produtos',
  produtos,
  permitirEstoqueNegativo,
  onAdicionarProduto,
  busca: buscaControlada,
  onBuscaChange,
  buscaInputId,
  buscaPlaceholder = 'Digite o produto ou código...',
  buscaInputRef,
  className = 'panel-card pdv-catalog-col',
  actionTitlePrefix = 'Adicionar'
}: CatalogoProdutosGridProps) {
  const [buscaInterna, setBuscaInterna] = useState('');
  const [categoriaAtiva, setCategoriaAtiva] = useState('');
  const [mostrarForaDoDia, setMostrarForaDoDia] = useState(false);

  const busca = buscaControlada !== undefined ? buscaControlada : buscaInterna;
  const atualizarBusca = (valor: string) => {
    if (onBuscaChange) {
      onBuscaChange(valor);
    } else {
      setBuscaInterna(valor);
    }
  };

  const produtosDisponiveisHoje = useMemo(
    () => produtos.filter((p) => isProdutoDisponivelHoje(p)),
    [produtos]
  );
  const ocultosForaDoDia = produtos.length - produtosDisponiveisHoje.length;
  const baseProdutos = mostrarForaDoDia ? produtos : produtosDisponiveisHoje;

  const mapaCategorias = useMemo(() => {
    const counts: Record<string, number> = {};
    baseProdutos.forEach((p) => {
      const cat = p.categoria || 'Geral';
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }, [baseProdutos]);

  const produtosOrdenadosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const filtrados = baseProdutos.filter((p) => {
      const cat = p.categoria || 'Geral';
      if (categoriaAtiva && cat !== categoriaAtiva) return false;
      if (!q) return true;
      return (
        p.nome.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        (p.marca || '').toLowerCase().includes(q) ||
        String(p.id).toLowerCase().includes(q)
      );
    });

    // Estoque (> 0) primeiro, esgotados depois; ordem alfabética pt-BR dentro de cada grupo
    return filtrados.sort((a, b) => {
      const hasA = (Number(a.estoque_atual) || 0) > 0 ? 1 : 0;
      const hasB = (Number(b.estoque_atual) || 0) > 0 ? 1 : 0;
      if (hasA !== hasB) return hasB - hasA;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [baseProdutos, categoriaAtiva, busca]);

  return (
    <div className={className}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
          gap: 10,
          flexWrap: 'wrap'
        }}
      >
        <h3 style={{ fontSize: 16 }}>{titulo}</h3>
        <div style={{ position: 'relative', flex: 1, minWidth: 220, maxWidth: 340 }}>
          <Search
            size={15}
            color="#94a3b8"
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            ref={buscaInputRef}
            id={buscaInputId}
            className="field-input"
            placeholder={buscaPlaceholder}
            value={busca}
            onChange={(e) => atualizarBusca(e.target.value)}
            style={{ paddingLeft: 32 }}
          />
        </div>
      </div>

      {/* CHIPS DE CATEGORIAS COM CONTADOR */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        <button
          type="button"
          className={`btn ${categoriaAtiva === '' ? 'btn-primary' : ''}`}
          style={{ padding: '5px 11px', fontSize: 12 }}
          onClick={() => setCategoriaAtiva('')}
        >
          Todos ({baseProdutos.length})
        </button>
        {ocultosForaDoDia > 0 && (
          <button
            type="button"
            className={`btn ${mostrarForaDoDia ? 'btn-warning' : ''}`}
            style={{ padding: '5px 11px', fontSize: 12 }}
            onClick={() => setMostrarForaDoDia((prev) => !prev)}
            title="Exibir ou ocultar pratos pausados / fora do dia programado"
          >
            📅 {mostrarForaDoDia ? 'Ocultar fora do dia' : `Fora do dia (${ocultosForaDoDia})`}
          </button>
        )}
        {mapaCategorias.map(([cat, count]) => (
          <button
            key={cat}
            type="button"
            className={`btn ${categoriaAtiva === cat ? 'btn-primary' : ''}`}
            style={{ padding: '5px 11px', fontSize: 12 }}
            onClick={() => setCategoriaAtiva(cat)}
          >
            {cat} ({count})
          </button>
        ))}
      </div>

      {produtosOrdenadosFiltrados.length === 0 ? (
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 12px' }}>
          Nenhum produto encontrado para o filtro atual.
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
            gap: 10
          }}
        >
          {produtosOrdenadosFiltrados.map((p) => {
            const estNum = Number(p.estoque_atual) || 0;
            const isEsgotado = estNum <= 0;
            const isCritico = !isEsgotado && estNum <= (Number(p.estoque_minimo) || 0);
            const dispInfo = descreverDisponibilidadeProduto(p);
            return (
              <button
                key={p.id}
                type="button"
                className={`prod-card ${isEsgotado && !permitirEstoqueNegativo ? 'esgotado' : ''}`}
                style={!dispInfo.disponivelHoje ? { opacity: 0.72, borderStyle: 'dashed' } : undefined}
                onClick={() => onAdicionarProduto(p)}
                title={
                  isEsgotado && !permitirEstoqueNegativo
                    ? `${p.nome} — Produto esgotado`
                    : `${actionTitlePrefix} ${p.nome}`
                }
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11, color: '#c4b5fd', fontWeight: 700 }}>
                      {p.categoria || 'Geral'}
                    </span>
                    {!dispInfo.disponivelHoje && (
                      <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 700 }}>
                        {dispInfo.textoCurto}
                      </span>
                    )}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginTop: 2, color: '#ffffff' }}>
                    {p.nome}
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <strong style={{ color: '#34d399', fontSize: 15 }}>
                    {formatarMoeda(p.preco_venda)}
                  </strong>
                  <span className={`prod-stock ${isEsgotado ? 'esgotado' : isCritico ? 'critico' : ''}`}>
                    {isEsgotado ? '🚫 ESGOTADO' : `${estNum} un`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
