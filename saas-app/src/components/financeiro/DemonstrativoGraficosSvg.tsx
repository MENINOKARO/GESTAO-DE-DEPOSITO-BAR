import type {
  ItemAgrupadoContabil,
  SerieDiariaContabil
} from '../../utils/demonstrativoContabil';
import { formatarMoeda } from '../../utils/formatters';

interface DemonstrativoGraficosSvgProps {
  serieDiaria: SerieDiariaContabil[];
  porFormaPagamento: ItemAgrupadoContabil[];
  saidasPorCategoria: ItemAgrupadoContabil[];
}

const CORES_PAGAMENTO = ['#10b981', '#38bdf8', '#a78bfa', '#f59e0b', '#f472b6', '#94a3b8'];
const CORES_SAIDAS = ['#f87171', '#fb923c', '#facc15', '#c084fc', '#60a5fa'];

function BarraProporcionalLista({
  titulo,
  itens,
  cores,
  vazioMsg
}: {
  titulo: string;
  itens: ItemAgrupadoContabil[];
  cores: string[];
  vazioMsg: string;
}) {
  return (
    <div
      style={{
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 12,
        padding: 14
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: 'var(--text-main)' }}>
        {titulo}
      </div>
      {itens.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '16px 0' }}>{vazioMsg}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {itens.map((item, idx) => {
            const cor = cores[idx % cores.length];
            const largura = Math.max(4, Math.min(100, item.pct));
            return (
              <div key={item.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                  <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>
                    {item.label} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({item.qtd}x)</span>
                  </span>
                  <span style={{ fontWeight: 700, color: cor }}>
                    {formatarMoeda(item.valor)} ({item.pct.toFixed(1)}%)
                  </span>
                </div>
                <div style={{ height: 7, borderRadius: 99, background: 'rgba(148, 163, 184, 0.14)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${largura}%`,
                      height: '100%',
                      background: cor,
                      borderRadius: 99
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Gráficos SVG leves (Entradas vs Saídas diárias) e barras proporcionais por forma de pagamento/categoria.
 */
export function DemonstrativoGraficosSvg({
  serieDiaria,
  porFormaPagamento,
  saidasPorCategoria
}: DemonstrativoGraficosSvgProps) {
  const ultimosDias = serieDiaria.slice(-14);
  const maxValor = Math.max(
    1,
    ...ultimosDias.map((d) => Math.max(d.entradas, d.saidas))
  );

  const svgWidth = Math.max(360, ultimosDias.length * 46);
  const chartHeight = 140;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* GRÁFICO SVG: EVOLUÇÃO DIÁRIA ENTRADAS VS SAÍDAS */}
      <div
        style={{
          background: 'rgba(15, 23, 42, 0.72)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 12,
          padding: 14
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 10
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-main)' }}>
            📈 Evolução Diária (Entradas × Saídas no Caixa)
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 11.5 }}>
            <span style={{ color: '#34d399', fontWeight: 700 }}>● Entradas</span>
            <span style={{ color: '#f87171', fontWeight: 700 }}>● Saídas</span>
          </div>
        </div>

        {ultimosDias.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '24px 0', textAlign: 'center' }}>
            Sem movimentações registradas no período selecionado.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <svg
              viewBox={`0 0 ${svgWidth} ${chartHeight + 28}`}
              style={{ width: '100%', minWidth: Math.min(svgWidth, 560), height: 175, display: 'block' }}
            >
              <line
                x1={0}
                y1={chartHeight}
                x2={svgWidth}
                y2={chartHeight}
                stroke="rgba(148, 163, 184, 0.25)"
                strokeWidth={1}
              />
              {ultimosDias.map((d, idx) => {
                const slotW = svgWidth / ultimosDias.length;
                const centerX = idx * slotW + slotW / 2;
                const hEnt = Math.round((d.entradas / maxValor) * (chartHeight - 16));
                const hSai = Math.round((d.saidas / maxValor) * (chartHeight - 16));
                return (
                  <g key={d.dataYmd}>
                    <title>
                      {`${d.label} | Entradas: ${formatarMoeda(d.entradas)} | Saídas: ${formatarMoeda(d.saidas)} | Saldo: ${formatarMoeda(d.saldo)}`}
                    </title>
                    <rect
                      x={centerX - 13}
                      y={chartHeight - hEnt}
                      width={11}
                      height={Math.max(2, hEnt)}
                      rx={3}
                      fill="#10b981"
                    />
                    <rect
                      x={centerX + 2}
                      y={chartHeight - hSai}
                      width={11}
                      height={Math.max(2, hSai)}
                      rx={3}
                      fill="#f87171"
                    />
                    <text
                      x={centerX}
                      y={chartHeight + 16}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#94a3b8"
                    >
                      {d.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* DISTRIBUIÇÃO POR FORMA DE PAGAMENTO E CATEGORIAS DE SAÍDA */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        <BarraProporcionalLista
          titulo="💳 Mix de Entradas por Forma de Pagamento"
          itens={porFormaPagamento}
          cores={CORES_PAGAMENTO}
          vazioMsg="Nenhuma entrada no período."
        />
        <BarraProporcionalLista
          titulo="🧾 Composição de Saídas por Categoria"
          itens={saidasPorCategoria}
          cores={CORES_SAIDAS}
          vazioMsg="Nenhuma saída paga no período."
        />
      </div>
    </div>
  );
}
