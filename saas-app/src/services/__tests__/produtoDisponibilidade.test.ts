import { describe, expect, it } from 'vitest';
import {
  descreverDisponibilidadeProduto,
  formatarDataLocalYmd,
  isDisponibilidadeAtivaNaData,
  isProdutoDisponivelHoje,
  normalizarDisponibilidadeProduto,
  proximosDiasAtivosProduto
} from '../../utils/produtoDisponibilidade';

describe('produtoDisponibilidade - Pratos do Dia / Dia sim, dia não', () => {
  it('mantém disponível todos os dias quando disponibilidade não está definida ou modo SEMPRE', () => {
    const seg = new Date(2026, 11, 7, 12, 0, 0); // 2026-12-07 (Seg)
    expect(isProdutoDisponivelHoje({ ativo: true }, seg)).toBe(true);
    expect(isProdutoDisponivelHoje({ ativo: true, disponibilidade: { modo: 'SEMPRE' } }, seg)).toBe(true);
    expect(descreverDisponibilidadeProduto({ ativo: true }, seg)).toMatchObject({
      disponivelHoje: true,
      agendado: false,
      textoCurto: 'Todos os dias'
    });
  });

  it('respeita pausa manual (ativo === false) independente da agenda', () => {
    const seg = new Date(2026, 11, 7, 12, 0, 0);
    expect(isProdutoDisponivelHoje({ ativo: false }, seg)).toBe(false);
    expect(
      isProdutoDisponivelHoje(
        { ativo: false, disponibilidade: { modo: 'ALTERNADO', dataInicio: '2026-12-07', intervaloDias: 2 } },
        seg
      )
    ).toBe(false);
    expect(descreverDisponibilidadeProduto({ ativo: false }, seg)).toMatchObject({
      disponivelHoje: false,
      agendado: true,
      textoCurto: 'Pausado',
      badgeTipo: 'danger'
    });
  });

  it('alterna corretamente no modo Dia sim, dia não (inclusive virada de mês e ano)', () => {
    const disp = { modo: 'ALTERNADO' as const, dataInicio: '2026-12-30', intervaloDias: 2 };
    // Antes do início: inativo
    expect(isDisponibilidadeAtivaNaData(disp, new Date(2026, 11, 29, 23, 30, 0))).toBe(false);
    // Dia 0 (30/12): ativo (inclusive às 23:30 local, sem virar às 21h UTC!)
    expect(isDisponibilidadeAtivaNaData(disp, new Date(2026, 11, 30, 23, 30, 0))).toBe(true);
    // Dia 1 (31/12): inativo
    expect(isDisponibilidadeAtivaNaData(disp, new Date(2026, 11, 31, 10, 0, 0))).toBe(false);
    // Dia 2 (01/01/2027 - virada de ano): ativo
    expect(isDisponibilidadeAtivaNaData(disp, new Date(2027, 0, 1, 10, 0, 0))).toBe(true);
    // Dia 3 (02/01/2027): inativo
    expect(isDisponibilidadeAtivaNaData(disp, new Date(2027, 0, 2, 10, 0, 0))).toBe(false);
  });

  it('filtra corretamente no modo Dias Fixos da Semana (ex.: Feijoada Qua=3 e Sáb=6)', () => {
    const disp = { modo: 'DIAS_SEMANA' as const, diasSemana: [3, 6] };
    const qua = new Date(2026, 11, 9, 12, 0, 0); // 09/12/2026 = Quarta
    const qui = new Date(2026, 11, 10, 12, 0, 0); // 10/12/2026 = Quinta
    const sab = new Date(2026, 11, 12, 12, 0, 0); // 12/12/2026 = Sábado

    expect(isProdutoDisponivelHoje({ ativo: true, disponibilidade: disp }, qua)).toBe(true);
    expect(isProdutoDisponivelHoje({ ativo: true, disponibilidade: disp }, qui)).toBe(false);
    expect(isProdutoDisponivelHoje({ ativo: true, disponibilidade: disp }, sab)).toBe(true);
  });

  it('calcula próximos 4 dias ativos e descrição curta corretamente', () => {
    const disp = { modo: 'ALTERNADO' as const, dataInicio: '2026-12-07', intervaloDias: 2 };
    const ter = new Date(2026, 11, 8, 12, 0, 0); // 08/12/2026 = dia não (amanhã é dia sim)

    expect(descreverDisponibilidadeProduto({ ativo: true, disponibilidade: disp }, ter)).toMatchObject({
      disponivelHoje: false,
      agendado: true,
      textoCurto: 'Próx: Amanhã',
      badgeTipo: 'warn'
    });

    const prox = proximosDiasAtivosProduto(disp, 4, ter);
    expect(prox).toEqual(['09/12 (Qua)', '11/12 (Sex)', '13/12 (Dom)', '15/12 (Ter)']);
  });

  it('normaliza disponibilidade e formata YYYY-MM-DD local', () => {
    expect(formatarDataLocalYmd(new Date(2026, 0, 5, 23, 59, 0))).toBe('2026-01-05');
    expect(normalizarDisponibilidadeProduto({ modo: 'DIAS_SEMANA', diasSemana: [6, 3, 3, 9, -1] })).toEqual({
      modo: 'DIAS_SEMANA',
      diasSemana: [3, 6]
    });
  });
});
