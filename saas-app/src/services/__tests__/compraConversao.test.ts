import { describe, expect, it } from 'vitest';
import { calcularConversaoCompra } from '../../utils/compraConversao';

describe('compraConversao - Fator de Conversão / Rendimento na Entrada de Compra', () => {
  it('converte 10 kg x 5 porções/kg a R$ 6,00/kg em 50 un a R$ 1,20/un e total R$ 60,00', () => {
    const res = calcularConversaoCompra({
      quantidadeComprada: 10,
      fatorRendimento: 5,
      custoUnitarioCompra: 6
    });

    expect(res.quantidadeEstoqueFinal).toBe(50);
    expect(res.valorTotalFinanceiro).toBe(60);
    expect(res.custoUnitarioEstoque).toBe(1.2);
    expect(res.fatorRendimento).toBe(5);
    expect(res.resumoConversao).toBe('Conv: 10 x 5 = 50 un');
  });

  it('recalcula fator de rendimento a partir do total de porções informado diretamente', () => {
    const res = calcularConversaoCompra({
      quantidadeComprada: 10,
      rendimentoTotal: 50,
      custoUnitarioCompra: 6
    });

    expect(res.fatorRendimento).toBe(5);
    expect(res.quantidadeEstoqueFinal).toBe(50);
    expect(res.custoUnitarioEstoque).toBe(1.2);
    expect(res.valorTotalFinanceiro).toBe(60);
    expect(res.resumoConversao).toBe('Conv: 10 x 5 = 50 un');
  });

  it('preserva precisão em dízimas (ex.: 1 fardo por R$ 100,00 rendendo 3 un) e trata zero com segurança', () => {
    const resDizima = calcularConversaoCompra({
      quantidadeComprada: 1,
      rendimentoTotal: 3,
      custoUnitarioCompra: 100
    });
    expect(resDizima.custoUnitarioEstoque).toBe(33.3333);
    expect(Number((resDizima.quantidadeEstoqueFinal * resDizima.custoUnitarioEstoque).toFixed(2))).toBe(100);

    const resZero = calcularConversaoCompra({
      quantidadeComprada: 0,
      fatorRendimento: 5,
      custoUnitarioCompra: 10
    });
    expect(resZero.quantidadeEstoqueFinal).toBe(0);
    expect(resZero.custoUnitarioEstoque).toBe(0);
    expect(resZero.resumoConversao).toBe('');
  });
});
