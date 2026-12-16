import { useState } from 'react';
import { useAdminMaster, type AdminMasterTabProps } from '../hooks/useAdminMaster';
import { MasterResumoKpis } from './admin-master/MasterResumoKpis';
import { EmpresasLicencasTable } from './admin-master/EmpresasLicencasTable';
import { FaturasComprovantesModal } from './admin-master/FaturasComprovantesModal';
import { SuporteRemotoPanel } from './admin-master/SuporteRemotoPanel';
import { PerfilConfigSaasPanel } from './admin-master/PerfilConfigSaasPanel';
import { AdminCadastrosModals } from './admin-master/AdminCadastrosModals';
import { MasterConviteWhatsAppModal } from './admin-master/MasterConviteWhatsAppModal';

export function AdminMasterTab(props: AdminMasterTabProps) {
  const m = useAdminMaster(props);
  const [conviteZapAberto, setConviteZapAberto] = useState(false);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <MasterResumoKpis m={m} onAbrirConviteZap={() => setConviteZapAberto(true)} />
      <EmpresasLicencasTable m={m} />
      <FaturasComprovantesModal m={m} />
      <SuporteRemotoPanel m={m} />
      <PerfilConfigSaasPanel m={m} />
      <AdminCadastrosModals m={m} />
      <MasterConviteWhatsAppModal
        aberto={conviteZapAberto}
        onFechar={() => setConviteZapAberto(false)}
        m={m}
      />
    </div>
  );
}
