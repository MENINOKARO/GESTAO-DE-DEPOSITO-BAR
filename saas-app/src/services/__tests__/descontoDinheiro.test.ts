import { describe, expect, it } from 'vitest';
import {
  calcularDescontoDinheiro,
  distribuirDescontoNosItens,
  normalizarPercentualDescontoInput,
  parsePercentualDesconto
} from '../../utils/descontoDinheiro';

describe('descontoDinheiro - normalização e cálculo contábil', () => {
  it('normaliza entradas com e sem símbolo % corretamente', () => {
    expect(normalizarPercentualDescontoInput('5')).toBe('5%');
    expect(normalizarPercentualDescontoInput('5%')).toBe('5%');
    expect(normalizarPercentualDescontoInput('7,5')).toBe('7,5%');
    expect(normalizarPercentualDescontoInput('')).toBe('');
    expect(normalizarPercentualDescontoInput('%')).toBe('');

    expect(parsePercentualDesconto('5')).toBe(5);
    expect(parsePercentualDesconto('5%')).toBe(5);
    expect(parsePercentualDesconto('12,5%')).toBe(12.5);
    expect(parsePercentualDesconto('-3')).toBe(0);
    expect(parsePercentualDesconto('150%')).toBe(100);
  });

  it('aplica desconto apenas em Dinheiro e respeita o limite definido pelo Dono', () => {
    const emDinheiro = calcularDescontoDinheiro(100, 'Dinheiro', 5, 10);
    expect(emDinheiro).toEqual({
      descontoPctAplicado: 5,
      descontoValor: 5,
      totalComDesconto: 95,
      limitadoPeloTeto: false
    });

    const acimaDoTeto = calcularDescontoDinheiro(200, 'Dinheiro', 15, 8);
    expect(acimaDoTeto).toEqual({
      descontoPctAplicado: 8,
      descontoValor: 16,
      totalComDesconto: 184,
      limitadoPeloTeto: true
    });

    const emPix = calcularDescontoDinheiro(100, 'PIX', 5, 10);
    expect(emPix).toEqual({
      descontoPctAplicado: 0,
      descontoValor: 0,
      totalComDesconto: 100,
      limitadoPeloTeto: false
    });
  });

  it('distribui o desconto nos itens mantendo fechamento contábil exato até o centavo', () => {
    const itens = [
      { quantidade: 1, precoUnitario: 33.33 },
      { quantidade: 1, precoUnitario: 33.33 },
      { quantidade: 1, precoUnitario: 33.34 }
    ];
    const desc = calcularDescontoDinheiro(100, 'Dinheiro', 7, 10);
    expect(desc.descontoValor).toBe(7);
    expect(desc.totalComDesconto).toBe(93);

    const distribuidos = distribuirDescontoNosItens(itens, desc.descontoValor);
    const somaLiquida = Number(
      distribuidos.reduce((acc, it) => acc + it.valorTotalLiquido, 0).toFixed(2)
    );
    expect(somaLiquida).toBe(93);
  });
});
