import { describe, expect, it } from 'vitest';
import type { PainelSnapshot } from '../../types/domain';
import { calcularDemonstrativoContabil } from '../../utils/demonstrativoContabil';

function criarSnapshotMock(): PainelSnapshot {
  return {
    empresa: {
      id: 'EMP-TEST',
      grupo_id: 'GRP-TEST',
      tipo: 'MATRIZ',
      nome: 'Depósito Teste',
      dono_nome: 'Dono Teste',
      cnpj: '',
      telefone: '',
      cidade: 'SAO PAULO',
      chave_pix: '',
      drive_folder_id: '',
      planilha_espelho_id: '',
      plano: 'PRO',
      status_assinatura: 'ATIVO',
      setup_concluido: true
    },
    configsExtras: {
      permitirEstoqueNegativo: false,
      driveUrl: '',
      spreadsheetUrl: '',
      webappUrl: '',
      autoRefresh: true,
      intervaloRefreshMin: 5,
      backupAuto: false,
      taxaDeliveryPadrao: 5,
      descontoMaximoDinheiroPct: 10
    },
    kpis: {
      faturamentoDia: 200,
      faturamentoMes: 1000,
      vendasHojeCount: 2,
      saldoCaixa: 450,
      valorEstoqueVenda: 2000,
      valorEstoqueCusto: 1200,
      produtosBaixoEstoque: 1,
      obrigacoesPendentesCount: 2,
      totalPagarPendente: 300,
      totalReceberPendente: 150
    },
    produtos: [
      {
        id: 'PROD-1',
        empresa_id: 'EMP-TEST',
        nome: 'Cerveja Lata',
        categoria: 'Cervejas',
        marca: 'Skol',
        volume: '350ml',
        preco_venda: 5,
        estoque_minimo: 10,
        custo_medio: 3,
        margem_pct: 40,
        preco_sugerido: 5,
        estoque_atual: 50,
        ativo: true
      }
    ],
    vendas: [
      {
        id: 'V1',
        empresa_id: 'EMP-TEST',
        data_hora: '2026-12-03T10:00:00Z',
        produto_id: 'PROD-1',
        produto_nome: 'Cerveja Lata',
        quantidade: 20,
        valor_unitario: 5,
        valor_total: 100,
        forma_pagamento: 'PIX',
        origem: 'Balcão',
        pedido_id: 'PED-1',
        cliente_nome: 'Consumidor',
        vendedor: 'João'
      },
      {
        id: 'V2',
        empresa_id: 'EMP-TEST',
        data_hora: '2026-12-02T14:00:00Z',
        produto_id: 'PROD-1',
        produto_nome: 'Cerveja Lata',
        quantidade: 40,
        valor_unitario: 5,
        valor_total: 200,
        forma_pagamento: 'Dinheiro',
        origem: 'Delivery',
        pedido_id: 'PED-2',
        cliente_nome: 'Maria',
        vendedor: 'João'
      }
    ],
    comandas: [],
    delivery: [],
    caixa: [
      {
        id: 'C1',
        empresa_id: 'EMP-TEST',
        data_hora: '2026-12-02T14:00:00Z',
        tipo: 'ENTRADA',
        valor: 200,
        forma_pagamento: 'Dinheiro',
        descricao: 'Delivery #2',
        operador: 'João',
        origem: 'DELIVERY'
      },
      {
        id: 'C2',
        empresa_id: 'EMP-TEST',
        data_hora: '2026-12-03T10:00:00Z',
        tipo: 'ENTRADA',
        valor: 100,
        forma_pagamento: 'PIX',
        descricao: 'Venda PDV',
        operador: 'João',
        origem: 'PDV'
      },
      {
        id: 'C3',
        empresa_id: 'EMP-TEST',
        data_hora: '2026-12-03T11:00:00Z',
        tipo: 'SAIDA',
        valor: 50,
        forma_pagamento: 'Dinheiro',
        descricao: 'Sangria para troco',
        operador: 'João',
        origem: 'SANGRIA'
      },
      {
        id: 'C4-CANC',
        empresa_id: 'EMP-TEST',
        data_hora: '2026-12-03T12:00:00Z',
        tipo: 'ENTRADA',
        valor: 999,
        forma_pagamento: 'CANCELADO',
        descricao: '[CANCELADO] Teste estornado',
        operador: 'João',
        origem: 'CANCELADO'
      }
    ],
    contasPagar: [
      {
        id: 'CP1',
        empresa_id: 'EMP-TEST',
        descricao: 'Energia elétrica',
        categoria: 'Despesa Fixa',
        fornecedor: 'Enel',
        valor: 80,
        vencimento: '2026-12-01',
        status: 'PENDENTE'
      },
      {
        id: 'CP2',
        empresa_id: 'EMP-TEST',
        descricao: 'Comissão João',
        categoria: 'Comissões',
        fornecedor: 'João',
        valor: 20,
        vencimento: '2026-12-03',
        status: 'PAGO',
        data_pagamento: '2026-12-03'
      }
    ],
    contasReceber: [
      {
        id: 'CR1',
        empresa_id: 'EMP-TEST',
        data: '2026-12-01',
        cliente: 'Carlos',
        descricao: 'Fiado balcão',
        valor: 150,
        status: 'PENDENTE'
      }
    ],
    clientes: [],
    usuarios: [],
    logs: []
  };
}

describe('calcularDemonstrativoContabil', () => {
  it('calcula Fluxo de Caixa Real excluindo cancelados e categorizando entradas/saídas', () => {
    const snap = criarSnapshotMock();
    const res = calcularDemonstrativoContabil(
      snap,
      { periodo: 'MES_ATUAL' },
      new Date(2026, 11, 3, 15, 0, 0)
    );

    expect(res.regimeCaixa.entradas).toBe(300);
    expect(res.regimeCaixa.saidas).toBe(50);
    expect(res.regimeCaixa.saldoPeriodo).toBe(250);
    expect(res.regimeCaixa.saldoAtualCaixa).toBe(450);
    expect(res.regimeCaixa.porFormaPagamento.map((p) => p.label)).toEqual(['Dinheiro', 'PIX']);
    expect(res.regimeCaixa.saidasPorCategoria[0].label).toBe('Sangrias / Retiradas');
  });

  it('calcula DRE Gerencial com CMV, margem bruta e lucro líquido operacional', () => {
    const snap = criarSnapshotMock();
    const res = calcularDemonstrativoContabil(
      snap,
      { periodo: 'MES_ATUAL' },
      new Date(2026, 11, 3, 15, 0, 0)
    );

    // 60 unidades * R$5 = 300 receita | 60 * R$3 = 180 CMV => 120 margem (40%)
    expect(res.dreGerencial.receitaLiquida).toBe(300);
    expect(res.dreGerencial.cmvEstimado).toBe(180);
    expect(res.dreGerencial.margemBrutaValor).toBe(120);
    expect(res.dreGerencial.margemBrutaPct).toBe(40);
    // Despesas: CP1 (80) + Sangria (50) = 130; Comissoes: CP2 (20) => Lucro: 120 - 130 - 20 = -30
    expect(res.dreGerencial.despesasOperacionais).toBe(130);
    expect(res.dreGerencial.comissoesEntregas).toBe(20);
    expect(res.dreGerencial.lucroLiquidoValor).toBe(-30);
    expect(res.dreGerencial.qtdVendas).toBe(2);
    expect(res.dreGerencial.ticketMedio).toBe(150);
  });

  it('gera alertas críticos de contas vencidas, fiado em aberto e ordena série diária', () => {
    const snap = criarSnapshotMock();
    const res = calcularDemonstrativoContabil(
      snap,
      { periodo: 'MES_ATUAL' },
      new Date(2026, 11, 3, 15, 0, 0)
    );

    expect(res.saudeFinanceira.contasVencidasQtd).toBe(1);
    expect(res.saudeFinanceira.contasVencidasValor).toBe(80);
    expect(res.saudeFinanceira.fiadoEmAberto).toBe(150);
    expect(res.saudeFinanceira.alertas.some((a) => a.nivel === 'critico')).toBe(true);
    expect(res.serieDiaria.map((d) => d.dataYmd)).toEqual(['2026-12-02', '2026-12-03']);
  });
});
