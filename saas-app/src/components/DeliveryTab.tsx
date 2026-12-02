import { useDelivery, type DeliveryTabProps } from '../hooks/useDelivery';
import { EntregadoresResumoBar } from './delivery/EntregadoresResumoBar';
import { NovoPedidoDeliveryModal } from './delivery/NovoPedidoDeliveryModal';
import { DeliveryKanbanList } from './delivery/DeliveryKanbanList';

export function DeliveryTab(props: DeliveryTabProps) {
  const d = useDelivery(props);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <EntregadoresResumoBar d={d} />
      <NovoPedidoDeliveryModal d={d} />
      <DeliveryKanbanList d={d} />
    </div>
  );
}
