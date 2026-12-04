import { useState } from 'react';
import { useFinanceiro, type FinanceiroTabProps } from '../hooks/useFinanceiro';
import { ComissoesTaxasSection } from './financeiro/ComissoesTaxasSection';
import { ContasPagarSection } from './financeiro/ContasPagarSection';
import { ContasReceberFiadoSection } from './financeiro/ContasReceberFiadoSection';
import { CaixaMovimentacaoPanel } from './financeiro/CaixaMovimentacaoPanel';
import { FinanceiroModals } from './financeiro/FinanceiroModals';
import { FinanceiroReceberModals } from './financeiro/FinanceiroReceberModals';
import { DemonstrativoFiscalCard } from './financeiro/DemonstrativoFiscalCard';
import { DemonstrativoFiscalModal } from './financeiro/DemonstrativoFiscalModal';

export function FinanceiroTab(props: FinanceiroTabProps) {
  const f = useFinanceiro(props);
  const [modalDemonstrativoAberto, setModalDemonstrativoAberto] = useState(false);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <DemonstrativoFiscalCard
        snapshot={props.snapshot}
        onAbrirCompleto={() => setModalDemonstrativoAberto(true)}
      />
      <ComissoesTaxasSection f={f} />
      <ContasPagarSection f={f} />
      <ContasReceberFiadoSection f={f} />
      <CaixaMovimentacaoPanel f={f} />
      <FinanceiroModals f={f} />
      <FinanceiroReceberModals f={f} />
      <DemonstrativoFiscalModal
        aberto={modalDemonstrativoAberto}
        onFechar={() => setModalDemonstrativoAberto(false)}
        snapshot={props.snapshot}
        onNotify={props.onNotify}
      />
    </div>
  );
}
