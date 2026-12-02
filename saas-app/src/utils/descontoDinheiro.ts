/**
 * Regras compartilhadas para normalização e cálculo de Desconto em Dinheiro (%).
 * Aplicável no PDV, Comandas e Delivery quando a forma de pagamento for 'Dinheiro'.
 */

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/** Extrai valor numérico percentual (0..100) de entradas como "5", "5%", "5,5%". */
export function parsePercentualDesconto(raw: string | number | undefined | null): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    return Math.min(100, Math.max(0, round2(raw)));
  }
  const texto = String(raw || '').replace(/%/g, '').replace(',', '.').trim();
  if (!texto) return 0;
  const num = parseFloat(texto);
  if (!Number.isFinite(num)) return 0;
  return Math.min(100, Math.max(0, round2(num)));
}

/**
 * Normaliza entrada do usuário em percentual:
 * - "5" -> "5%"
 * - "5%" -> "5%"
 * - "" -> ""
 */
export function normalizarPercentualDescontoInput(raw: string): string {
  const limpo = String(raw || '').replace(/[^0-9.,%]/g, '').trim();
  if (!limpo || limpo === '%') return '';
  const semPct = limpo.replace(/%/g, '');
  if (!semPct) return '';
  return `${semPct}%`;
}

export interface ResultadoDescontoDinheiro {
  descontoPctAplicado: number;
  descontoValor: number;
  totalComDesconto: number;
  limitadoPeloTeto: boolean;
}

/** Calcula desconto apenas para pagamento em Dinheiro, respeitando o teto configurado pelo Dono. */
export function calcularDescontoDinheiro(
  subtotalBruto: number,
  formaPagamento: string,
  descontoSolicitadoPct: number,
  limiteMaximoPct: number
): ResultadoDescontoDinheiro {
  const bruto = Math.max(0, round2(Number(subtotalBruto) || 0));
  const teto = Math.min(100, Math.max(0, Number(limiteMaximoPct) || 0));
  if (String(formaPagamento || '').trim() !== 'Dinheiro' || bruto <= 0 || teto <= 0) {
    return {
      descontoPctAplicado: 0,
      descontoValor: 0,
      totalComDesconto: bruto,
      limitadoPeloTeto: false
    };
  }
  const solicitado = Math.max(0, Number(descontoSolicitadoPct) || 0);
  const limitadoPeloTeto = solicitado > teto;
  const descontoPctAplicado = Math.min(solicitado, teto);
  const descontoValor = round2(bruto * (descontoPctAplicado / 100));
  const totalComDesconto = round2(Math.max(0, bruto - descontoValor));
  return {
    descontoPctAplicado,
    descontoValor,
    totalComDesconto,
    limitadoPeloTeto
  };
}

/**
 * Distribui o desconto proporcionalmente nos itens para que a soma contábil
 * de `valor_total` das vendas feche exatamente com o valor líquido recebido.
 */
export function distribuirDescontoNosItens<T extends { quantidade: number; precoUnitario: number }>(
  itens: T[],
  descontoValorTotal: number
): Array<T & { valorTotalLiquido: number; precoUnitarioLiquido: number }> {
  const brutoTotal = round2(
    itens.reduce((acc, it) => acc + (Number(it.quantidade) || 0) * (Number(it.precoUnitario) || 0), 0)
  );
  const descTotal = Math.min(brutoTotal, Math.max(0, round2(descontoValorTotal)));
  if (descTotal <= 0 || brutoTotal <= 0 || itens.length === 0) {
    return itens.map((it) => {
      const preco = round2(Number(it.precoUnitario) || 0);
      const qtd = Math.max(0, Number(it.quantidade) || 0);
      return {
        ...it,
        precoUnitarioLiquido: preco,
        valorTotalLiquido: round2(qtd * preco)
      };
    });
  }

  let acumuladoDesconto = 0;
  return itens.map((it, idx) => {
    const qtd = Math.max(1, Number(it.quantidade) || 1);
    const brutoItem = round2(qtd * (Number(it.precoUnitario) || 0));
    const descItem =
      idx === itens.length - 1
        ? round2(descTotal - acumuladoDesconto)
        : round2((brutoItem / brutoTotal) * descTotal);
    acumuladoDesconto = round2(acumuladoDesconto + descItem);
    const valorTotalLiquido = round2(Math.max(0, brutoItem - descItem));
    const precoUnitarioLiquido = round2(valorTotalLiquido / qtd);
    return {
      ...it,
      precoUnitarioLiquido,
      valorTotalLiquido
    };
  });
}

/** Monta linhas contábeis de `vendas` (Supabase/Local) já com desconto proporcional aplicado. */
export function montarVendasComandaLiquidas(params: {
  itens: Array<{ produto_id?: string | null; produto_nome: string; quantidade: number; preco_unitario: number }>;
  descontoValor: number;
  empresaId: string;
  agora: string;
  formaPagamento: string;
  pedidoId: string;
  clienteNome: string;
  vendedor: string;
  gerarIdFn: (prefix: string) => string;
}) {
  const distribuidos = distribuirDescontoNosItens(
    params.itens.map((item) => ({ item, quantidade: item.quantidade, precoUnitario: item.preco_unitario })),
    params.descontoValor
  );
  return distribuidos.map((x) => ({
    id: params.gerarIdFn('VN'),
    empresa_id: params.empresaId,
    data_hora: params.agora,
    produto_id: x.item.produto_id || '',
    produto_nome: x.item.produto_nome,
    quantidade: x.item.quantidade,
    valor_unitario: x.precoUnitarioLiquido,
    valor_total: x.valorTotalLiquido,
    forma_pagamento: params.formaPagamento,
    origem: 'Comanda' as const,
    pedido_id: params.pedidoId,
    cliente_nome: params.clienteNome,
    vendedor: params.vendedor
  }));
}
