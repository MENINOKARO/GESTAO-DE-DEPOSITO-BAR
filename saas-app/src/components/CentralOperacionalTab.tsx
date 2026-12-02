import { useCentralOperacional, type CentralOperacionalTabProps } from '../hooks/useCentralOperacional';
import { PainelInteligenteView } from './central-operacional/PainelInteligenteView';
import { ConferenciaCaixaView } from './central-operacional/ConferenciaCaixaView';
import { FechamentoFiscalView } from './central-operacional/FechamentoFiscalView';
import { CentralRelatoriosView } from './central-operacional/CentralRelatoriosView';

export function CentralOperacionalTab(props: CentralOperacionalTabProps) {
  const c = useCentralOperacional(props);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PainelInteligenteView c={c} />
      <ConferenciaCaixaView c={c} />
      <FechamentoFiscalView c={c} />
      <CentralRelatoriosView c={c} />
    </div>
  );
}
