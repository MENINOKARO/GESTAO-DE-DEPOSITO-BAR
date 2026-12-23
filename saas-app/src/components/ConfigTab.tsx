import { useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { useConfigTab, type ConfigTabProps } from '../hooks/useConfigTab';
import { ConfigEmpresaForm } from './config/ConfigEmpresaForm';
import { ConfigIntegracoesBotDrive } from './config/ConfigIntegracoesBotDrive';
import { ConfigImpressoraTermica } from './config/ConfigImpressoraTermica';
import { DiagnosticoLogsPanel } from './config/DiagnosticoLogsPanel';
import { AtualizacoesAppCard } from './config/AtualizacoesAppCard';
import { PrimeirosPassosGuia, type AbaGuiaInicial } from './PrimeirosPassosGuia';

export function ConfigTab(props: ConfigTabProps & { onIrAba?: (aba: AbaGuiaInicial) => void }) {
  const cfg = useConfigTab(props);
  const [mostrarGuia, setMostrarGuia] = useState(false);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {props.onIrAba && (
        mostrarGuia ? (
          <PrimeirosPassosGuia
            snapshot={props.snapshot}
            onIrAba={(aba) => {
              setMostrarGuia(false);
              props.onIrAba?.(aba);
            }}
            onDispensar={() => setMostrarGuia(false)}
          />
        ) : (
          <div className="panel-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <GraduationCap size={20} color="#38bdf8" />
              <div>
                <strong style={{ fontSize: 14 }}>Guia de Primeiros Passos</strong>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Revise o passo a passo inicial para configurar empresa, produtos, clientes e equipe.
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setMostrarGuia(true)}>
              <GraduationCap size={14} /> Abrir Guia Inicial
            </button>
          </div>
        )
      )}
      <ConfigEmpresaForm cfg={cfg} />
      <ConfigImpressoraTermica cfg={cfg} />
      <ConfigIntegracoesBotDrive cfg={cfg} />
      <AtualizacoesAppCard configMaster={cfg.configMasterPublica} />
      <DiagnosticoLogsPanel />
    </div>
  );
}
