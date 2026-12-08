import { calcularConversaoCompra } from '../../utils/compraConversao';
import { formatarMoeda } from '../../utils/formatters';

interface CompraConversaoBoxProps {
  usarConversao: boolean;
  onUsarConversaoChange: (ativo: boolean) => void;
  compraQtd: string;
  compraCustoUnit: string;
  fatorRendimento: string;
  onFatorRendimentoChange: (valor: string) => void;
  rendimentoTotal: string;
  onRendimentoTotalChange: (valor: string) => void;
}

export function CompraConversaoBox({
  usarConversao,
  onUsarConversaoChange,
  compraQtd,
  compraCustoUnit,
  fatorRendimento,
  onFatorRendimentoChange,
  rendimentoTotal,
  onRendimentoTotalChange
}: CompraConversaoBoxProps) {
  const qtdNum = parseFloat(compraQtd.replace(',', '.')) || 0;
  const custoNum = parseFloat(compraCustoUnit.replace(',', '.')) || 0;
  const fatorNum = parseFloat(fatorRendimento.replace(',', '.')) || 0;
  const totalPorcoesNum = parseFloat(rendimentoTotal.replace(',', '.')) || 0;

  const previa = usarConversao
    ? calcularConversaoCompra({
        quantidadeComprada: qtdNum,
        fatorRendimento: fatorNum,
        rendimentoTotal: totalPorcoesNum > 0 ? totalPorcoesNum : undefined,
        custoUnitarioCompra: custoNum
      })
    : null;

  return (
    <div
      style={{
        marginTop: 10,
        padding: '8px 10px',
        borderRadius: 10,
        background: usarConversao ? 'rgba(14, 165, 233, 0.08)' : 'rgba(15, 23, 42, 0.45)',
        border: usarConversao
          ? '1px solid rgba(56, 189, 248, 0.35)'
          : '1px solid rgba(148, 163, 184, 0.2)'
      }}
    >
      <label
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          fontSize: 12,
          fontWeight: 600,
          color: usarConversao ? '#38bdf8' : '#cbd5e1',
          cursor: 'pointer'
        }}
      >
        <input
          type="checkbox"
          checked={usarConversao}
          onChange={(e) => onUsarConversaoChange(e.target.checked)}
        />
        Converter unidade / Rendimento na entrada (ex.: kg / fardo → porções / unidades)
      </label>

      {usarConversao && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label className="field-label">Rendimento por unidade (ex.: 5 porções/kg)</label>
              <input
                type="text"
                inputMode="decimal"
                className="field-input"
                placeholder="Ex: 5"
                value={fatorRendimento}
                onChange={(e) => onFatorRendimentoChange(e.target.value.replace(/[^0-9.,]/g, ''))}
              />
            </div>
            <div>
              <label className="field-label">Ou Total de porções / un (ex.: 50)</label>
              <input
                type="text"
                inputMode="decimal"
                className="field-input"
                placeholder="Ex: 50"
                value={rendimentoTotal}
                onChange={(e) => onRendimentoTotalChange(e.target.value.replace(/[^0-9.,]/g, ''))}
              />
            </div>
          </div>

          {previa && previa.quantidadeEstoqueFinal > 0 && (
            <div
              style={{
                fontSize: 12,
                color: '#bae6fd',
                background: 'rgba(2, 132, 199, 0.14)',
                padding: '6px 10px',
                borderRadius: 8
              }}
            >
              Entrarão <strong>{previa.quantidadeEstoqueFinal} un</strong> no estoque • Custo unitário:{' '}
              <strong>{formatarMoeda(previa.custoUnitarioEstoque)}</strong> • Total financeiro:{' '}
              <strong>{formatarMoeda(previa.valorTotalFinanceiro)}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
