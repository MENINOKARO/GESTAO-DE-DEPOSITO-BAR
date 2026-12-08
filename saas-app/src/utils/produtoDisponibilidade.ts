import type { DisponibilidadeProduto, Produto } from '../types/domain';

export const DIAS_SEMANA_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

export function formatarDataLocalYmd(dataRef: Date = new Date()): string {
  const ano = dataRef.getFullYear();
  const mes = String(dataRef.getMonth() + 1).padStart(2, '0');
  const dia = String(dataRef.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function parseYmdLocal(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const d = new Date(ano, mes - 1, dia, 12, 0, 0, 0);
  if (d.getFullYear() !== ano || d.getMonth() !== mes - 1 || d.getDate() !== dia) {
    return null;
  }
  return d;
}

function diffDiasCorridosLocal(dataAlvo: Date, dataInicio: Date): number {
  const utcAlvo = Date.UTC(dataAlvo.getFullYear(), dataAlvo.getMonth(), dataAlvo.getDate());
  const utcInicio = Date.UTC(dataInicio.getFullYear(), dataInicio.getMonth(), dataInicio.getDate());
  return Math.round((utcAlvo - utcInicio) / 86400000);
}

export function normalizarDisponibilidadeProduto(
  disp?: DisponibilidadeProduto | null
): DisponibilidadeProduto {
  if (!disp || disp.modo === 'SEMPRE') {
    return { modo: 'SEMPRE' };
  }
  if (disp.modo === 'DIAS_SEMANA') {
    const diasUnicos = Array.from(
      new Set(
        (Array.isArray(disp.diasSemana) ? disp.diasSemana : [])
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
      )
    ).sort((a, b) => a - b);
    return { modo: 'DIAS_SEMANA', diasSemana: diasUnicos };
  }
  const dataInicio = String(disp.dataInicio || '').trim() || formatarDataLocalYmd();
  const intervaloDias = Math.max(2, Math.floor(Number(disp.intervaloDias) || 2));
  return { modo: 'ALTERNADO', dataInicio, intervaloDias };
}

export function isDisponibilidadeAtivaNaData(
  disp?: DisponibilidadeProduto | null,
  dataRef: Date = new Date()
): boolean {
  if (!disp || disp.modo === 'SEMPRE') return true;
  if (disp.modo === 'DIAS_SEMANA') {
    const dias = Array.isArray(disp.diasSemana) ? disp.diasSemana : [];
    if (dias.length === 0) return false;
    return dias.includes(dataRef.getDay());
  }
  if (disp.modo === 'ALTERNADO') {
    const inicio = parseYmdLocal(String(disp.dataInicio || ''));
    if (!inicio) return true;
    const intervalo = Math.max(2, Math.floor(Number(disp.intervaloDias) || 2));
    const diff = diffDiasCorridosLocal(dataRef, inicio);
    return diff >= 0 && diff % intervalo === 0;
  }
  return true;
}

export function isProdutoDisponivelHoje(
  produto: Pick<Produto, 'ativo' | 'disponibilidade'>,
  dataRef: Date = new Date()
): boolean {
  if (produto.ativo === false) return false;
  return isDisponibilidadeAtivaNaData(produto.disponibilidade, dataRef);
}

export function proximosDiasAtivosProduto(
  disp?: DisponibilidadeProduto | null,
  qtd = 4,
  dataRef: Date = new Date()
): string[] {
  const resultado: string[] = [];
  const base = new Date(dataRef.getFullYear(), dataRef.getMonth(), dataRef.getDate(), 12, 0, 0, 0);
  for (let offset = 0; offset <= 60 && resultado.length < qtd; offset++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, 12, 0, 0, 0);
    if (isDisponibilidadeAtivaNaData(disp, d)) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dow = DIAS_SEMANA_LABELS[d.getDay()];
      resultado.push(`${dd}/${mm} (${dow})`);
    }
  }
  return resultado;
}

export function descreverDisponibilidadeProduto(
  produto: Pick<Produto, 'ativo' | 'disponibilidade'>,
  dataRef: Date = new Date()
): {
  disponivelHoje: boolean;
  agendado: boolean;
  textoCurto: string;
  badgeTipo: 'ok' | 'warn' | 'danger' | 'neutral';
} {
  if (produto.ativo === false) {
    return {
      disponivelHoje: false,
      agendado: true,
      textoCurto: 'Pausado',
      badgeTipo: 'danger'
    };
  }

  const disp = produto.disponibilidade;
  if (!disp || disp.modo === 'SEMPRE') {
    return {
      disponivelHoje: true,
      agendado: false,
      textoCurto: 'Todos os dias',
      badgeTipo: 'neutral'
    };
  }

  if (isDisponibilidadeAtivaNaData(disp, dataRef)) {
    return {
      disponivelHoje: true,
      agendado: true,
      textoCurto: disp.modo === 'ALTERNADO' ? 'Hoje: Ativo (Dia sim/não)' : 'Hoje: Ativo',
      badgeTipo: 'ok'
    };
  }

  const amanha = new Date(dataRef.getFullYear(), dataRef.getMonth(), dataRef.getDate() + 1, 12, 0, 0, 0);
  if (isDisponibilidadeAtivaNaData(disp, amanha)) {
    return {
      disponivelHoje: false,
      agendado: true,
      textoCurto: 'Próx: Amanhã',
      badgeTipo: 'warn'
    };
  }

  const proximos = proximosDiasAtivosProduto(disp, 1, amanha);
  return {
    disponivelHoje: false,
    agendado: true,
    textoCurto: proximos[0] ? `Próx: ${proximos[0]}` : 'Fora do dia',
    badgeTipo: 'warn'
  };
}
