import type { AdminMasterState } from '../../hooks/useAdminMaster';
import { ConviteWhatsAppModal } from '../common/ConviteWhatsAppModal';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  m: AdminMasterState;
}

export function MasterConviteWhatsAppModal({ aberto, onFechar, m }: Props) {
  return (
    <ConviteWhatsAppModal
      aberto={aberto}
      onFechar={onFechar}
      sessao={m.sessao}
      cfgMaster={m.cfgMaster || m.dados?.configMaster}
      onNotify={m.onNotify}
    />
  );
}
