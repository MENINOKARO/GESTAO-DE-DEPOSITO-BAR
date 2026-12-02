import { normalizarPercentualDescontoInput, parsePercentualDesconto } from '../../utils/descontoDinheiro';
import { formatarMoeda } from '../../utils/formatters';

interface DescontoDinheiroBoxProps {
  formaPagamento: string;
  subtotalBruto: number;
  descontoInput: string;
  onDescontoInputChange: (novo: string) => void;
  limiteMaximoPct: number;
  descontoValor: number;
  limitadoPeloTeto: boolean;
}

/**
 * Campo reutilizável de Desconto em Dinheiro (%) para PDV, Comandas e Delivery.
 * Aceita digitação numérica ("5" ou "5%") e normaliza automaticamente para "%".
 */
export function DescontoDinheiroBox({
  formaPagamento,
  subtotalBruto,
  descontoInput,
  onDescontoInputChange,
  limiteMaximoPct,
  descontoValor,
  limitadoPeloTeto
}: DescontoDinheiroBoxProps) {
  if (formaPagamento !== 'Dinheiro') return null;

  const teto = Math.max(0, Number(limiteMaximoPct) || 0);
  if (teto <= 0) {
    return (
      <div
        style={{
          fontSize: 11.5,
          color: 'var(--text-muted)',
          padding: '6px 10px',
          borderRadius: 8,
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        Desconto em dinheiro desabilitado (limite configurado pelo Dono: 0%).
      </div>
    );
  }

  const pctDigitado = parsePercentualDesconto(descontoInput);

  return (
    <div
      style={{
        padding: 10,
        borderRadius: 10,
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid rgba(251, 191, 36, 0.3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <span style={{ fontSize: 12.5, color: '#fde68a', fontWeight: 600 }}>
            🏷️ Desconto em Dinheiro (%)
          </span>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Limite permitido: <strong>{teto}%</strong>
          </div>
        </div>
        <div style={{ width: 110 }}>
          <input
            type="text"
            inputMode="decimal"
            className="field-input"
            style={{ textAlign: 'right', fontWeight: 700 }}
            placeholder="0%"
            value={descontoInput}
            onChange={(e) => onDescontoInputChange(e.target.value.replace(/[^0-9.,%]/g, ''))}
            onBlur={() => {
              const norm = normalizarPercentualDescontoInput(descontoInput);
              if (!norm) {
                onDescontoInputChange('');
                return;
              }
              const val = Math.min(teto, parsePercentualDesconto(norm));
              onDescontoInputChange(val > 0 ? `${val}%` : '');
            }}
          />
        </div>
      </div>

      {limitadoPeloTeto && pctDigitado > teto && (
        <div style={{ fontSize: 11, color: '#fbbf24' }}>
          ⚠️ Limitado ao teto configurado pelo Dono ({teto}%).
        </div>
      )}

      {descontoValor > 0 && subtotalBruto > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#34d399' }}>
          <span>Desconto aplicado ({Math.min(pctDigitado, teto)}%):</span>
          <strong>-{formatarMoeda(descontoValor)}</strong>
        </div>
      )}
    </div>
  );
}
