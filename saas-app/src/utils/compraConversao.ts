export interface EntradaConversaoCompra {
  quantidadeComprada: number;
  fatorRendimento?: number;
  rendimentoTotal?: number;
  custoUnitarioCompra: number;
}

export interface ResultadoConversaoCompra {
  quantidadeComprada: number;
  fatorRendimento: number;
  quantidadeEstoqueFinal: number;
  valorTotalFinanceiro: number;
  custoUnitarioEstoque: number;
  resumoConversao: string;
}

export function calcularConversaoCompra(
  entrada: EntradaConversaoCompra
): ResultadoConversaoCompra {
  const quantidadeComprada = Math.max(0, Number(entrada.quantidadeComprada) || 0);
  const custoUnitarioCompra = Math.max(0, Number(entrada.custoUnitarioCompra) || 0);
  const valorTotalFinanceiro = Number((quantidadeComprada * custoUnitarioCompra).toFixed(2));

  let quantidadeEstoqueFinal = 0;
  let fatorRendimento = 0;

  if (entrada.rendimentoTotal !== undefined && Number(entrada.rendimentoTotal) > 0) {
    quantidadeEstoqueFinal = Number(Number(entrada.rendimentoTotal).toFixed(2));
    fatorRendimento =
      quantidadeComprada > 0
        ? Number((quantidadeEstoqueFinal / quantidadeComprada).toFixed(4))
        : 0;
  } else {
    fatorRendimento = Math.max(0, Number(entrada.fatorRendimento) || 0);
    quantidadeEstoqueFinal = Number((quantidadeComprada * fatorRendimento).toFixed(2));
  }

  const custoUnitarioEstoque =
    quantidadeEstoqueFinal > 0
      ? Number((valorTotalFinanceiro / quantidadeEstoqueFinal).toFixed(4))
      : 0;

  const fatorFmt = Number(fatorRendimento.toFixed(2));
  const resumoConversao =
    quantidadeComprada > 0 && quantidadeEstoqueFinal > 0
      ? `Conv: ${quantidadeComprada} x ${fatorFmt} = ${quantidadeEstoqueFinal} un`
      : '';

  return {
    quantidadeComprada,
    fatorRendimento,
    quantidadeEstoqueFinal,
    valorTotalFinanceiro,
    custoUnitarioEstoque,
    resumoConversao
  };
}
