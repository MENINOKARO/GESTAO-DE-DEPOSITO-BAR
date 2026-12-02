import { useEstoque, type EstoqueTabProps } from '../hooks/useEstoque';
import { ProdutosCatalogoTable } from './estoque/ProdutosCatalogoTable';
import { ProdutoFormModal } from './estoque/ProdutoFormModal';
import { EntradaNotaFiscalModal } from './estoque/EntradaNotaFiscalModal';
import { MovimentacoesValidadePanel } from './estoque/MovimentacoesValidadePanel';

export function EstoqueTab(props: EstoqueTabProps) {
  const e = useEstoque(props);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ProdutosCatalogoTable e={e} />
      <ProdutoFormModal e={e} />
      <EntradaNotaFiscalModal e={e} />
      <MovimentacoesValidadePanel e={e} />
    </div>
  );
}
