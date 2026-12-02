import { useConfigTab, type ConfigTabProps } from '../hooks/useConfigTab';
import { ConfigEmpresaForm } from './config/ConfigEmpresaForm';
import { ConfigIntegracoesBotDrive } from './config/ConfigIntegracoesBotDrive';
import { ConfigImpressoraTermica } from './config/ConfigImpressoraTermica';
import { DiagnosticoLogsPanel } from './config/DiagnosticoLogsPanel';

export function ConfigTab(props: ConfigTabProps) {
  const cfg = useConfigTab(props);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ConfigEmpresaForm cfg={cfg} />
      <ConfigImpressoraTermica cfg={cfg} />
      <ConfigIntegracoesBotDrive cfg={cfg} />
      <DiagnosticoLogsPanel />
    </div>
  );
}
