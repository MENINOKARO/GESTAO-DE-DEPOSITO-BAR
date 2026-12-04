import { useMemo } from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react';
import type { PainelSnapshot } from '../../types/domain';
import { calcularDemonstrativoContabil } from '../../utils/demonstrativoContabil';
import { formatarMoeda } from '../../utils/formatters';

interface DemonstrativoFiscalCardProps {
  snapshot: PainelSnapshot;
  onAbrirCompleto: () => void;
}

/**
 * Card-resumo KPI vivo do Demonstrativo Fiscal & Financeiro-Contábil (Mês Atual),
 * compartilhado entre o Painel Inteligente e o Módulo Financeiro & Obrigações.
 */
export function DemonstrativoFiscalCard({
  snapshot,
  onAbrirCompleto
}: DemonstrativoFiscalCardProps) {
  const demo = useMemo(
    () => calcularDemonstrativoContabil(snapshot, { periodo: 'MES_ATUAL' }),
    [snapshot]
  );

  const { regimeCaixa, dreGerencial, saudeFinanceira } = demo;
  const totalMov = regimeCaixa.entradas + regimeCaixa.saidas;
  const pctEntradas = totalMov > 0 ? Math.round((regimeCaixa.entradas / totalMov) * 100) : 50;
  const alertaPrincipal = saudeFinanceira.alertas[0];
  const temAlertaCritico = saudeFinanceira.alertas.some((a) => a.nivel !== 'ok');

  return (
    <div
      className="panel-card"
      style={{
        borderColor: 'rgba(139, 92, 246, 0.35)',
        background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 27, 75, 0.45))'
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14
        }}
      >
        <div>
          <h3 style={{ fontSize: 16.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart3 size={18} color="#a78bfa" />
            <span>Demonstrativo Fiscal &amp; Contábil ({demo.periodoLabel})</span>
          </h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Visão Híbrida Master: Fluxo de Caixa Real + DRE Gerencial (Margem e Lucro Líquido).
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onAbrirCompleto}
          style={{ whiteSpace: 'nowrap' }}
        >
          <BarChart3 size={15} /> Abrir Demonstrativo &amp; Gráficos
        </button>
      </div>

      {/* 4 KPIS PRINCIPAIS */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: 10,
          marginBottom: 12
        }}
      >
        <div className="kpi-card kpi-left-ok" style={{ padding: 11 }}>
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <TrendingUp size={13} color="#34d399" /> Entradas (Caixa)
          </div>
          <strong style={{ fontSize: 18, color: '#34d399' }}>{formatarMoeda(regimeCaixa.entradas)}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {regimeCaixa.qtdEntradas} recebimento(s)
          </div>
        </div>

        <div className="kpi-card kpi-left-danger" style={{ padding: 11 }}>
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <TrendingDown size={13} color="#f87171" /> Saídas (Caixa)
          </div>
          <strong style={{ fontSize: 18, color: '#f87171' }}>{formatarMoeda(regimeCaixa.saidas)}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {regimeCaixa.qtdSaidas} pagamento(s)
          </div>
        </div>

        <div className="kpi-card kpi-left-purple" style={{ padding: 11 }}>
          <div className="kpi-label">Saldo Líquido Período</div>
          <strong style={{ fontSize: 18, color: regimeCaixa.saldoPeriodo >= 0 ? '#c4b5fd' : '#f87171' }}>
            {formatarMoeda(regimeCaixa.saldoPeriodo)}
          </strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Caixa atual: {formatarMoeda(regimeCaixa.saldoAtualCaixa)}
          </div>
        </div>

        <div
          className="kpi-card"
          style={{
            padding: 11,
            borderLeft: `3px solid ${dreGerencial.lucroLiquidoValor >= 0 ? '#38bdf8' : '#f59e0b'}`
          }}
        >
          <div className="kpi-label">Lucro Líquido (DRE)</div>
          <strong style={{ fontSize: 18, color: dreGerencial.lucroLiquidoValor >= 0 ? '#38bdf8' : '#fbbf24' }}>
            {formatarMoeda(dreGerencial.lucroLiquidoValor)}
          </strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Margem Bruta {dreGerencial.margemBrutaPct.toFixed(1)}% • Líq {dreGerencial.lucroLiquidoPct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* BARRA PROPORCIONAL ENTRADAS VS SAÍDAS + ALERTA PRINCIPAL */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            height: 8,
            borderRadius: 99,
            background: 'rgba(248, 113, 113, 0.35)',
            overflow: 'hidden',
            display: 'flex'
          }}
          title={`Entradas ${pctEntradas}% vs Saídas ${100 - pctEntradas}%`}
        >
          <div style={{ width: `${pctEntradas}%`, background: '#10b981', transition: 'width 0.3s ease' }} />
        </div>

        {alertaPrincipal && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              fontSize: 12,
              padding: '7px 10px',
              borderRadius: 8,
              background: temAlertaCritico ? 'rgba(245, 158, 11, 0.10)' : 'rgba(16, 185, 129, 0.10)',
              border: `1px solid ${temAlertaCritico ? 'rgba(245, 158, 11, 0.30)' : 'rgba(16, 185, 129, 0.25)'}`,
              color: temAlertaCritico ? '#fde68a' : '#a7f3d0'
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {temAlertaCritico ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
              <strong>{alertaPrincipal.titulo}:</strong> {alertaPrincipal.detalhe}
            </span>
            <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
              Vendas: {dreGerencial.qtdVendas} • Ticket Médio: {formatarMoeda(dreGerencial.ticketMedio)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
