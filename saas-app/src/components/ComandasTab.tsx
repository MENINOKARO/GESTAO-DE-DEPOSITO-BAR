import { useComandas, type ComandasTabProps } from '../hooks/useComandas';
import { ComandasAbertasGrid } from './comandas/ComandasAbertasGrid';
import { ComandasEncerradasList } from './comandas/ComandasEncerradasList';
import { ComandaDetalhesModal } from './comandas/ComandaDetalhesModal';
import { FechamentoDivisaoModal } from './comandas/FechamentoDivisaoModal';
import { ConfigurarMesasModal } from './comandas/ConfigurarMesasModal';

export function ComandasTab(props: ComandasTabProps) {
  const cm = useComandas(props);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ComandasAbertasGrid cm={cm} />
      <ComandasEncerradasList cm={cm} />
      <ComandaDetalhesModal cm={cm} />
      <FechamentoDivisaoModal cm={cm} />
      <ConfigurarMesasModal cm={cm} />
    </div>
  );
}
