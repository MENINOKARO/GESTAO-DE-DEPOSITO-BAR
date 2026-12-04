import { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  FileDown,
  Printer,
  X
} from 'lucide-react';
import type { PainelSnapshot } from '../../types/domain';
import {
  calcularDemonstrativoContabil,
  type DemonstrativoContabilResultado,
  type PeriodoDemonstrativo
} from '../../utils/demonstrativoContabil';
import { formatarMoeda } from '../../utils/formatters';
import { DemonstrativoGraficosSvg } from './DemonstrativoGraficosSvg';

interface DemonstrativoFiscalModalProps {
  aberto: boolean;
  onFechar: () => void;
  snapshot: PainelSnapshot;
  onNotify?: (msg: string, tipo?: 'success' | 'error' | 'info' | 'warning') => void;
}

const BOTOES_PERIODO: Array<{ id: PeriodoDemonstrativo; label: string }> = [
  { id: 'HOJE', label: 'Hoje' },
  { id: 'MES_ATUAL', label: 'Mês Atual' },
  { id: 'MES_ANTERIOR', label: 'Mês Anterior' },
  { id: '30_DIAS', label: '30 Dias' },
  { id: 'PERSONALIZADO', label: 'Personalizado' }
];

function exportarPdfDemonstrativo(demo: DemonstrativoContabilResultado, nomeEmpresa: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${nomeEmpresa} — Demonstrativo Fiscal & Contábil`, 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Período: ${demo.periodoLabel} (${demo.dataInicio} a ${demo.dataFim})`, 14, 21);

  autoTable(doc, {
    startY: 34,
    head: [['Fluxo de Caixa Real (Regime de Caixa)', 'Valor']],
    body: [
      ['Entradas Efetivas', formatarMoeda(demo.regimeCaixa.entradas)],
      ['Saídas Pagas', formatarMoeda(demo.regimeCaixa.saidas)],
      ['Saldo Líquido do Período', formatarMoeda(demo.regimeCaixa.saldoPeriodo)],
      ['Saldo Atual em Caixa', formatarMoeda(demo.regimeCaixa.saldoAtualCaixa)]
    ],
    theme: 'grid',
    headStyles: { fillColor: [16, 185, 129] }
  });

  const yAposCaixa = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 85;

  autoTable(doc, {
    startY: yAposCaixa + 8,
    head: [['DRE Gerencial (Competência)', 'Valor', '% Receita']],
    body: [
      ['Receita Líquida de Vendas', formatarMoeda(demo.dreGerencial.receitaLiquida), '100,0%'],
      [
        '(-) CMV Estimado (Custo Produtos)',
        formatarMoeda(demo.dreGerencial.cmvEstimado),
        demo.dreGerencial.receitaLiquida > 0
          ? `${((demo.dreGerencial.cmvEstimado / demo.dreGerencial.receitaLiquida) * 100).toFixed(1)}%`
          : '0,0%'
      ],
      ['(=) Margem Bruta', formatarMoeda(demo.dreGerencial.margemBrutaValor), `${demo.dreGerencial.margemBrutaPct.toFixed(1)}%`],
      ['(-) Despesas Operacionais', formatarMoeda(demo.dreGerencial.despesasOperacionais), '--'],
      ['(-) Comissões & Entregas', formatarMoeda(demo.dreGerencial.comissoesEntregas), '--'],
      ['(=) Lucro Líquido Operacional', formatarMoeda(demo.dreGerencial.lucroLiquidoValor), `${demo.dreGerencial.lucroLiquidoPct.toFixed(1)}%`]
    ],
    theme: 'grid',
    headStyles: { fillColor: [109, 40, 217] }
  });

  const yAposDre = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 155;

  autoTable(doc, {
    startY: yAposDre + 8,
    head: [['Indicadores Patrimoniais & Obrigações', 'Valor']],
    body: [
      ['Contas a Pagar em Aberto', formatarMoeda(demo.saudeFinanceira.contasPagarAberto)],
      ['Contas Vencidas', `${demo.saudeFinanceira.contasVencidasQtd} (${formatarMoeda(demo.saudeFinanceira.contasVencidasValor)})`],
      ['Fiado a Receber (Carteira)', `${demo.saudeFinanceira.fiadoClientesQtd} cliente(s) — ${formatarMoeda(demo.saudeFinanceira.fiadoEmAberto)}`],
      ['Estoque a Custo / Venda', `${formatarMoeda(demo.saudeFinanceira.estoqueCusto)} / ${formatarMoeda(demo.saudeFinanceira.estoqueVenda)}`]
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59] }
  });

  doc.save(`Demonstrativo_Fiscal_${demo.dataInicio}_a_${demo.dataFim}.pdf`);
}

/**
 * Modal executivo completo do Demonstrativo Fiscal & Contábil (Visão Híbrida Master).
 */
export function DemonstrativoFiscalModal({
  aberto,
  onFechar,
  snapshot,
  onNotify
}: DemonstrativoFiscalModalProps) {
  const hojeYmd = new Date().toISOString().slice(0, 10);
  const [periodo, setPeriodo] = useState<PeriodoDemonstrativo>('MES_ATUAL');
  const [dataInicio, setDataInicio] = useState(`${hojeYmd.slice(0, 7)}-01`);
  const [dataFim, setDataFim] = useState(hojeYmd);

  const demo = useMemo(
    () =>
      calcularDemonstrativoContabil(snapshot, {
        periodo,
        dataInicio,
        dataFim
      }),
    [snapshot, periodo, dataInicio, dataFim]
  );

  if (!aberto) return null;

  const { regimeCaixa, dreGerencial, saudeFinanceira } = demo;

  return (
    <div
      className="modal-overlay"
      style={{ zIndex: 115, padding: 16 }}
      onClick={onFechar}
    >
      <div
        className="panel-card"
        style={{
          maxWidth: 1020,
          width: '100%',
          maxHeight: '92vh',
          overflowY: 'auto',
          borderColor: 'rgba(139, 92, 246, 0.45)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* CABEÇALHO */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            paddingBottom: 12,
            marginBottom: 14,
            borderBottom: '1px solid var(--border-subtle)'
          }}
        >
          <div>
            <h3 style={{ fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <BarChart3 size={20} color="#a78bfa" />
              <span>Demonstrativo Fiscal &amp; Financeiro-Contábil</span>
            </h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {snapshot.empresa.nome} • {demo.periodoLabel}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => {
                exportarPdfDemonstrativo(demo, snapshot.empresa.nome);
                onNotify?.('PDF do Demonstrativo Fiscal baixado!', 'success');
              }}
            >
              <FileDown size={14} /> Exportar PDF (Contador)
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => window.print()}
            >
              <Printer size={14} /> Imprimir
            </button>
            <button type="button" className="btn btn-danger btn-xs" onClick={onFechar}>
              <X size={14} /> Fechar
            </button>
          </div>
        </div>

        {/* SELETOR DE PERÍODO */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 14 }}>
          {BOTOES_PERIODO.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`btn btn-xs ${periodo === b.id ? 'btn-primary' : ''}`}
              onClick={() => setPeriodo(b.id)}
            >
              {b.label}
            </button>
          ))}
          {periodo === 'PERSONALIZADO' && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginLeft: 4 }}>
              <input
                type="date"
                className="field-input"
                style={{ width: 140, padding: '4px 8px', fontSize: 12 }}
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
              />
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>até</span>
              <input
                type="date"
                className="field-input"
                style={{ width: 140, padding: '4px 8px', fontSize: 12 }}
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* VISÃO HÍBRIDA LADO A LADO: REGIME DE CAIXA VS DRE GERENCIAL */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
            gap: 12,
            marginBottom: 14
          }}
        >
          {/* FLUXO DE CAIXA REAL */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              borderRadius: 12,
              padding: 14
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#34d399', marginBottom: 10 }}>
              💵 Fluxo de Caixa Real (Regime de Caixa)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Entradas efetivas ({regimeCaixa.qtdEntradas}):</span>
                <strong style={{ color: '#34d399' }}>+ {formatarMoeda(regimeCaixa.entradas)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Saídas pagas ({regimeCaixa.qtdSaidas}):</span>
                <strong style={{ color: '#f87171' }}>- {formatarMoeda(regimeCaixa.saidas)}</strong>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  paddingTop: 8,
                  borderTop: '1px solid var(--border-subtle)',
                  fontSize: 14
                }}
              >
                <span style={{ fontWeight: 700 }}>Saldo Líquido do Período:</span>
                <strong style={{ color: regimeCaixa.saldoPeriodo >= 0 ? '#34d399' : '#f87171' }}>
                  {formatarMoeda(regimeCaixa.saldoPeriodo)}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
                <span>Saldo acumulado atual em caixa:</span>
                <strong style={{ color: '#c4b5fd' }}>{formatarMoeda(regimeCaixa.saldoAtualCaixa)}</strong>
              </div>
            </div>
          </div>

          {/* DRE GERENCIAL EM CASCATA */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid rgba(139, 92, 246, 0.3)',
              borderRadius: 12,
              padding: 14
            }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#c4b5fd', marginBottom: 10 }}>
              📊 DRE Gerencial (Competência &amp; Margem)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Receita Líquida ({dreGerencial.qtdVendas} vendas):</span>
                <strong style={{ color: '#e2e8f0' }}>{formatarMoeda(dreGerencial.receitaLiquida)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fca5a5' }}>
                <span>(-) CMV Estimado (Custo Produtos):</span>
                <span>- {formatarMoeda(dreGerencial.cmvEstimado)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#38bdf8', fontWeight: 700 }}>
                <span>(=) Margem Bruta ({dreGerencial.margemBrutaPct.toFixed(1)}%):</span>
                <span>{formatarMoeda(dreGerencial.margemBrutaValor)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fca5a5' }}>
                <span>(-) Despesas Operacionais:</span>
                <span>- {formatarMoeda(dreGerencial.despesasOperacionais)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fca5a5' }}>
                <span>(-) Comissões &amp; Entregas:</span>
                <span>- {formatarMoeda(dreGerencial.comissoesEntregas)}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  paddingTop: 7,
                  borderTop: '1px solid var(--border-subtle)',
                  fontSize: 14
                }}
              >
                <span style={{ fontWeight: 700 }}>
                  (=) Lucro Líquido ({dreGerencial.lucroLiquidoPct.toFixed(1)}%):
                </span>
                <strong style={{ color: dreGerencial.lucroLiquidoValor >= 0 ? '#34d399' : '#f87171' }}>
                  {formatarMoeda(dreGerencial.lucroLiquidoValor)}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* GRÁFICOS SVG */}
        <div style={{ marginBottom: 14 }}>
          <DemonstrativoGraficosSvg
            serieDiaria={demo.serieDiaria}
            porFormaPagamento={regimeCaixa.porFormaPagamento}
            saidasPorCategoria={regimeCaixa.saidasPorCategoria}
          />
        </div>

        {/* SAÚDE FINANCEIRA, PATRIMÔNIO E ALERTAS */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 10,
            marginBottom: 12
          }}
        >
          <div className="kpi-card" style={{ padding: 10 }}>
            <div className="kpi-label">Contas a Pagar (Aberto)</div>
            <strong style={{ color: '#fbbf24', fontSize: 15 }}>
              {formatarMoeda(saudeFinanceira.contasPagarAberto)}
            </strong>
            <div style={{ fontSize: 11, color: '#f87171' }}>
              Vencidas: {saudeFinanceira.contasVencidasQtd} ({formatarMoeda(saudeFinanceira.contasVencidasValor)})
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 10 }}>
            <div className="kpi-label">Carteira Fiado a Receber</div>
            <strong style={{ color: '#38bdf8', fontSize: 15 }}>
              {formatarMoeda(saudeFinanceira.fiadoEmAberto)}
            </strong>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {saudeFinanceira.fiadoClientesQtd} cliente(s) com saldo
            </div>
          </div>
          <div className="kpi-card" style={{ padding: 10 }}>
            <div className="kpi-label">Patrimônio em Estoque</div>
            <strong style={{ color: '#c4b5fd', fontSize: 15 }}>
              {formatarMoeda(saudeFinanceira.estoqueCusto)} (Custo)
            </strong>
            <div style={{ fontSize: 11, color: '#34d399' }}>
              Potencial venda: {formatarMoeda(saudeFinanceira.estoqueVenda)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {saudeFinanceira.alertas.map((al) => (
            <div
              key={al.titulo}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 8,
                fontSize: 12.5,
                background:
                  al.nivel === 'critico'
                    ? 'rgba(239, 68, 68, 0.14)'
                    : al.nivel === 'atencao'
                      ? 'rgba(245, 158, 11, 0.12)'
                      : 'rgba(16, 185, 129, 0.12)',
                border: `1px solid ${
                  al.nivel === 'critico'
                    ? 'rgba(239, 68, 68, 0.35)'
                    : al.nivel === 'atencao'
                      ? 'rgba(245, 158, 11, 0.32)'
                      : 'rgba(16, 185, 129, 0.32)'
                }`
              }}
            >
              {al.nivel === 'ok' ? (
                <CheckCircle2 size={15} color="#34d399" />
              ) : (
                <AlertTriangle size={15} color={al.nivel === 'critico' ? '#f87171' : '#fbbf24'} />
              )}
              <span>
                <strong>{al.titulo}:</strong> {al.detalhe}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
