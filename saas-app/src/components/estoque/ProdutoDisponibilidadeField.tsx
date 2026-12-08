import { CalendarDays } from 'lucide-react';
import type { DisponibilidadeProduto, ModoDisponibilidadeProduto } from '../../types/domain';
import {
  DIAS_SEMANA_LABELS,
  formatarDataLocalYmd,
  proximosDiasAtivosProduto
} from '../../utils/produtoDisponibilidade';

interface ProdutoDisponibilidadeFieldProps {
  ativo: boolean;
  onAtivoChange: (ativo: boolean) => void;
  disponibilidade: DisponibilidadeProduto;
  onDisponibilidadeChange: (disp: DisponibilidadeProduto) => void;
  disabled?: boolean;
}

export function ProdutoDisponibilidadeField({
  ativo,
  onAtivoChange,
  disponibilidade,
  onDisponibilidadeChange,
  disabled = false
}: ProdutoDisponibilidadeFieldProps) {
  const modo = disponibilidade.modo || 'SEMPRE';
  const diasSelecionados = disponibilidade.diasSemana || [];
  const dataInicio = disponibilidade.dataInicio || formatarDataLocalYmd();
  const proximos = modo === 'SEMPRE' ? [] : proximosDiasAtivosProduto(disponibilidade, 4);

  function selecionarModo(novoModo: ModoDisponibilidadeProduto) {
    if (novoModo === 'SEMPRE') {
      onDisponibilidadeChange({ modo: 'SEMPRE' });
    } else if (novoModo === 'ALTERNADO') {
      onDisponibilidadeChange({
        modo: 'ALTERNADO',
        dataInicio: disponibilidade.dataInicio || formatarDataLocalYmd(),
        intervaloDias: 2
      });
    } else {
      onDisponibilidadeChange({
        modo: 'DIAS_SEMANA',
        diasSemana:
          diasSelecionados.length > 0 ? diasSelecionados : [1, 2, 3, 4, 5]
      });
    }
  }

  function alternarDiaSemana(dia: number) {
    const existe = diasSelecionados.includes(dia);
    const novos = existe
      ? diasSelecionados.filter((d) => d !== dia)
      : [...diasSelecionados, dia].sort((a, b) => a - b);
    onDisponibilidadeChange({ modo: 'DIAS_SEMANA', diasSemana: novos });
  }

  return (
    <div
      style={{
        background: 'rgba(14, 165, 233, 0.07)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        borderRadius: 12,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <CalendarDays size={14} /> Disponibilidade do Produto
        </div>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 600,
            color: ativo ? '#34d399' : '#f87171',
            cursor: disabled ? 'default' : 'pointer'
          }}
        >
          <select
            aria-label="Status do produto"
            className="field-select"
            value={ativo ? 'ATIVO' : 'PAUSADO'}
            onChange={(e) => onAtivoChange(e.target.value === 'ATIVO')}
            disabled={disabled}
            style={{
              padding: '4px 10px',
              fontSize: 12,
              fontWeight: 700,
              minWidth: 105,
              color: ativo ? '#34d399' : '#f87171',
              borderColor: ativo ? 'rgba(52, 211, 153, 0.45)' : 'rgba(248, 113, 113, 0.45)'
            }}
          >
            <option value="ATIVO">Ativo</option>
            <option value="PAUSADO">Pausado</option>
          </select>
        </label>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-xs ${modo === 'SEMPRE' ? 'btn-primary' : ''}`}
          onClick={() => selecionarModo('SEMPRE')}
          disabled={disabled}
        >
          Todos os dias
        </button>
        <button
          type="button"
          className={`btn btn-xs ${modo === 'ALTERNADO' ? 'btn-primary' : ''}`}
          onClick={() => selecionarModo('ALTERNADO')}
          disabled={disabled}
        >
          Dia sim, dia não
        </button>
        <button
          type="button"
          className={`btn btn-xs ${modo === 'DIAS_SEMANA' ? 'btn-primary' : ''}`}
          onClick={() => selecionarModo('DIAS_SEMANA')}
          disabled={disabled}
        >
          Dias fixos da semana
        </button>
      </div>

      {modo === 'ALTERNADO' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <label className="field-label">Começa ativo em (dia sim)</label>
              <input
                type="date"
                className="field-input"
                value={dataInicio}
                onChange={(e) =>
                  onDisponibilidadeChange({
                    modo: 'ALTERNADO',
                    dataInicio: e.target.value,
                    intervaloDias: 2
                  })
                }
                disabled={disabled}
              />
            </div>
            {!disabled && (
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  onDisponibilidadeChange({
                    modo: 'ALTERNADO',
                    dataInicio: formatarDataLocalYmd(),
                    intervaloDias: 2
                  })
                }
              >
                Começa hoje
              </button>
            )}
          </div>
          {proximos.length > 0 && (
            <div style={{ fontSize: 11.5, color: '#bae6fd' }}>
              Próximos dias ativos: <strong>{proximos.join(' • ')}</strong>
            </div>
          )}
        </div>
      )}

      {modo === 'DIAS_SEMANA' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {DIAS_SEMANA_LABELS.map((label, idx) => {
              const ativoDia = diasSelecionados.includes(idx);
              return (
                <button
                  key={label}
                  type="button"
                  className={`btn btn-xs ${ativoDia ? 'btn-success' : ''}`}
                  onClick={() => alternarDiaSemana(idx)}
                  disabled={disabled}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 11.5, color: proximos.length > 0 ? '#bae6fd' : '#fca5a5' }}>
            {proximos.length > 0 ? (
              <>
                Próximos dias ativos: <strong>{proximos.join(' • ')}</strong>
              </>
            ) : (
              'Selecione ao menos 1 dia da semana para este prato aparecer no cardápio.'
            )}
          </div>
        </div>
      )}
    </div>
  );
}
