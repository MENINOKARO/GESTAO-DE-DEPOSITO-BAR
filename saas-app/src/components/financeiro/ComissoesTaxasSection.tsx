import {
  Plus
} from 'lucide-react';
import type { FinanceiroState } from '../../hooks/useFinanceiro';

export function ComissoesTaxasSection({ f }: { f: FinanceiroState }) {
  const {
    snapshot,
    onIrConferencia,
    onIrFechamentoFiscal,
    subAba,
    setSubAba,
    setModalNovaContaOpen,
    kpisPagar,
    kpisReceber
  } = f;

  return (
    <>
      {/* CARDS DE NAVEGAÇÃO FINANCEIRA & FECHAMENTO */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
          gap: 12
        }}
      >
        <button
          type="button"
          className="panel-card"
          onClick={() => setSubAba(subAba === 'caixa' ? null : 'caixa')}
          style={{
            textAlign: 'left',
            cursor: 'pointer',
            border: subAba === 'caixa' ? '2px solid #3b82f6' : undefined,
            background: subAba === 'caixa' ? 'rgba(59, 130, 246, 0.14)' : undefined,
            color: 'var(--text-main)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: 16
          }}
        >
          <span style={{ fontSize: 22 }}>📒</span>
          <strong style={{ fontSize: 15, color: 'var(--text-main)' }}>Extrato do Caixa</strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {snapshot.caixa.length} movimentações
          </span>
        </button>

        <button
          type="button"
          className="panel-card"
          onClick={() => setSubAba(subAba === 'pagar' ? null : 'pagar')}
          style={{
            textAlign: 'left',
            cursor: 'pointer',
            border: subAba === 'pagar' ? '2px solid #ef4444' : undefined,
            background: subAba === 'pagar' ? 'rgba(239, 68, 68, 0.14)' : undefined,
            color: 'var(--text-main)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: 16
          }}
        >
          <span style={{ fontSize: 22 }}>💸</span>
          <strong style={{ fontSize: 15, color: 'var(--text-main)' }}>Contas a Pagar</strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {kpisPagar.qtdPendente} pendente(s)
          </span>
        </button>

        <button
          type="button"
          className="panel-card"
          onClick={() => setSubAba(subAba === 'receber' ? null : 'receber')}
          style={{
            textAlign: 'left',
            cursor: 'pointer',
            border: subAba === 'receber' ? '2px solid #22c55e' : undefined,
            background: subAba === 'receber' ? 'rgba(34, 197, 94, 0.14)' : undefined,
            color: 'var(--text-main)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: 16
          }}
        >
          <span style={{ fontSize: 22 }}>💰</span>
          <strong style={{ fontSize: 15, color: 'var(--text-main)' }}>Contas a Receber / Fiados</strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {kpisReceber.fiadosEmAberto} em aberto
          </span>
        </button>

        {onIrConferencia && (
          <button
            type="button"
            className="panel-card"
            onClick={onIrConferencia}
            style={{
              textAlign: 'left',
              cursor: 'pointer',
              color: 'var(--text-main)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: 16
            }}
          >
            <span style={{ fontSize: 22 }}>🧮</span>
            <strong style={{ fontSize: 15, color: 'var(--text-main)' }}>Conferência de Caixa</strong>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Bater gaveta e turno
            </span>
          </button>
        )}

        {onIrFechamentoFiscal && (
          <button
            type="button"
            className="panel-card"
            onClick={onIrFechamentoFiscal}
            style={{
              textAlign: 'left',
              cursor: 'pointer',
              color: 'var(--text-main)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: 16
            }}
          >
            <span style={{ fontSize: 22 }}>🧾</span>
            <strong style={{ fontSize: 15, color: 'var(--text-main)' }}>Fechamento Fiscal</strong>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Apuração mensal e notas
            </span>
          </button>
        )}
      </div>

      {subAba === 'pagar' && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setModalNovaContaOpen(true)}
          >
            <Plus size={15} />
            <span>Nova Conta a Pagar</span>
          </button>
        </div>
      )}

    </>
  );
}
