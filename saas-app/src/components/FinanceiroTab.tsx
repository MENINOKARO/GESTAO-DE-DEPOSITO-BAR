import { useFinanceiro, type FinanceiroTabProps } from '../hooks/useFinanceiro';
import { ComissoesTaxasSection } from './financeiro/ComissoesTaxasSection';
import { ContasPagarSection } from './financeiro/ContasPagarSection';
import { ContasReceberFiadoSection } from './financeiro/ContasReceberFiadoSection';
import { CaixaMovimentacaoPanel } from './financeiro/CaixaMovimentacaoPanel';
import { FinanceiroModals } from './financeiro/FinanceiroModals';
import { FinanceiroReceberModals } from './financeiro/FinanceiroReceberModals';

export function FinanceiroTab(props: FinanceiroTabProps) {
  const f = useFinanceiro(props);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ComissoesTaxasSection f={f} />
      <ContasPagarSection f={f} />
      <ContasReceberFiadoSection f={f} />
      <CaixaMovimentacaoPanel f={f} />
      <FinanceiroModals f={f} />
      <FinanceiroReceberModals f={f} />
    </div>
  );
}
