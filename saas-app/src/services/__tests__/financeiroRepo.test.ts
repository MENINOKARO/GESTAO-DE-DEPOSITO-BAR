import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContaPagar, SessaoAtiva } from '../../types/domain';

const sharedHelperMocks = vi.hoisted(() => ({
  obterWebappUrlSyncEmpresa: vi.fn(() => ''),
  notificarPlanilhaPosMutacao: vi.fn(),
  getTenantSupabaseClient: vi.fn(),
  gerarProximoIdContaPagar: vi.fn(async () => 'CP-0001'),
  formatarCodigoPedidoPadrao: vi.fn((v: string) => v),
  gerarProximoIdContasReceber: vi.fn(async () => 'CR-0001')
}));

vi.mock('../repositories/sharedRepoHelpers', () => sharedHelperMocks);

import {
  cadastrarContaPagar,
  cancelarContaPagar,
  contaPagarEhComissao,
  contaPagarEhTaxaEntrega,
  contaPagarEstaCancelada,
  movimentoCaixaEstaCancelado,
  registrarOuAcumularTaxaEntregaMotoboy
} from '../repositories/financeiroRepo';

function criarSessao(perfil: 'DONO' | 'ADMIN' | 'VENDEDOR' = 'DONO'): SessaoAtiva {
  return {
    token: 'tok-fin-1',
    usuario: {
      id: 'usr-1',
      empresa_id: 'emp-1',
      grupo_id: 'grp-1',
      nome: 'Gestor',
      username: 'gestor',
      email: 'gestor@empresa.com',
      perfil,
      ativo: true
    },
    empresa: {
      id: 'emp-1',
      grupo_id: 'grp-1',
      tipo: 'MATRIZ',
      nome: 'Depósito Teste',
      dono_nome: 'Gestor',
      cnpj: '',
      telefone: '',
      cidade: '',
      chave_pix: '',
      drive_folder_id: '',
      planilha_espelho_id: '',
      plano: 'PRO',
      status_assinatura: 'ATIVO',
      created_at: '2026-01-01T00:00:00Z',
      setup_concluido: true
    },
    unidades: [{ id: 'emp-1', nome: 'Depósito Teste', tipo: 'MATRIZ', grupo_id: 'grp-1', ehMatriz: true }],
    unidadeAtivaId: 'emp-1',
    modoBanco: 'SUPABASE'
  };
}

describe('financeiroRepo', () => {
  beforeEach(() => {
    sharedHelperMocks.getTenantSupabaseClient.mockReset();
    sharedHelperMocks.gerarProximoIdContaPagar.mockResolvedValue('CP-0001');
    sharedHelperMocks.notificarPlanilhaPosMutacao.mockReset();
  });

  describe('funções puras de classificação e status', () => {
    it('contaPagarEstaCancelada detecta status, forma_pagamento ou marcador na descrição', () => {
      expect(
        contaPagarEstaCancelada({ status: 'CANCELADO', forma_pagamento: 'Dinheiro', descricao: 'Luz' })
      ).toBe(true);
      expect(
        contaPagarEstaCancelada({ status: 'PENDENTE', forma_pagamento: 'CANCELADO', descricao: 'Água' })
      ).toBe(true);
      expect(
        contaPagarEstaCancelada({
          status: 'PENDENTE',
          forma_pagamento: 'Pix',
          descricao: 'Aluguel [CANCELADA: duplicada]'
        })
      ).toBe(true);
      expect(
        contaPagarEstaCancelada({ status: 'PENDENTE', forma_pagamento: 'Boleto', descricao: 'Internet' })
      ).toBe(false);
    });

    it('contaPagarEhTaxaEntrega identifica prefixo TXE- ou categoria Taxa de Entrega', () => {
      expect(contaPagarEhTaxaEntrega({ id: 'TXE-001', categoria: 'Operacional' })).toBe(true);
      expect(contaPagarEhTaxaEntrega({ id: 'CP-10', categoria: 'Taxa de Entrega' })).toBe(true);
      expect(contaPagarEhTaxaEntrega({ id: 'CP-11', categoria: 'Fornecedores' })).toBe(false);
    });

    it('contaPagarEhComissao identifica prefixos COM e categorias de comissão 10%', () => {
      expect(contaPagarEhComissao({ id: 'COM 0001', categoria: 'Outros' })).toBe(true);
      expect(contaPagarEhComissao({ id: 'COM-12', categoria: 'Outros' })).toBe(true);
      expect(contaPagarEhComissao({ id: 'CP-22', categoria: 'Comissão 10% (Vendedor)' })).toBe(true);
      expect(contaPagarEhComissao({ id: 'CP-23', categoria: 'comissao 10%' })).toBe(true);
      expect(contaPagarEhComissao({ id: 'CP-24', categoria: 'Energia' })).toBe(false);
    });

    it('movimentoCaixaEstaCancelado verifica forma_pagamento e origem', () => {
      expect(movimentoCaixaEstaCancelado({ forma_pagamento: 'CANCELADO', origem: 'PDV' })).toBe(true);
      expect(movimentoCaixaEstaCancelado({ forma_pagamento: 'Pix', origem: 'CANCELADO' })).toBe(true);
      expect(movimentoCaixaEstaCancelado({ forma_pagamento: 'Pix', origem: 'PDV' })).toBe(false);
    });
  });

  describe('cadastrarContaPagar (mock Supabase)', () => {
    it('realiza upsert em contas_a_pagar com empresa_id e notifica planilha', async () => {
      const upsertMock = vi.fn().mockResolvedValue({ error: null });
      const fromMock = vi.fn().mockReturnValue({ upsert: upsertMock });
      sharedHelperMocks.getTenantSupabaseClient.mockReturnValue({ from: fromMock });

      const sessao = criarSessao('DONO');
      const res = await cadastrarContaPagar(sessao, {
        descricao: 'Compra de Gelo',
        fornecedor: 'Gelo Sul',
        categoria: 'Insumos',
        valor: 150.5,
        vencimento: '2026-12-10',
        forma_pagamento: 'Pix'
      });

      expect(res).toEqual({ ok: true, msg: 'Conta a pagar CP-0001 cadastrada!' });
      expect(fromMock).toHaveBeenCalledWith('contas_a_pagar');
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'CP-0001',
          empresa_id: 'emp-1',
          descricao: 'Compra de Gelo',
          fornecedor: 'Gelo Sul',
          valor: 150.5,
          status: 'PENDENTE'
        }),
        { onConflict: 'id' }
      );
      expect(sharedHelperMocks.notificarPlanilhaPosMutacao).toHaveBeenCalledWith(sessao);
    });

    it('retorna erro sem lançar exceção quando Supabase falha no upsert', async () => {
      const upsertMock = vi.fn().mockResolvedValue({ error: { message: 'violação de constraint' } });
      sharedHelperMocks.getTenantSupabaseClient.mockReturnValue({
        from: vi.fn().mockReturnValue({ upsert: upsertMock })
      });

      const res = await cadastrarContaPagar(criarSessao('DONO'), {
        descricao: 'Teste',
        fornecedor: 'Forn',
        categoria: 'Geral',
        valor: 50,
        vencimento: '2026-12-10'
      });

      expect(res).toEqual({ ok: false, msg: 'violação de constraint' });
    });
  });

  describe('cancelarContaPagar (regras de negócio + mock Supabase)', () => {
    const contaBase: ContaPagar = {
      id: 'CP-0002',
      empresa_id: 'emp-1',
      descricao: 'Conta Energia',
      fornecedor: 'Companhia Elétrica',
      categoria: 'Utilidades',
      valor: 320,
      vencimento: '2026-12-15',
      status: 'PENDENTE',
      forma_pagamento: 'Boleto'
    };

    it('bloqueia cancelamento por usuário sem perfil DONO/ADMIN', async () => {
      const res = await cancelarContaPagar(criarSessao('VENDEDOR'), contaBase, 'Lançada errada');
      expect(res.ok).toBe(false);
      expect(res.msg).toContain('Apenas Dono e Admin');
    });

    it('exige motivo de cancelamento e impede cancelar conta PAGA', async () => {
      const semMotivo = await cancelarContaPagar(criarSessao('DONO'), contaBase, '   ');
      expect(semMotivo.ok).toBe(false);

      const contaPaga = await cancelarContaPagar(
        criarSessao('ADMIN'),
        { ...contaBase, status: 'PAGO' },
        'Duplicada'
      );
      expect(contaPaga).toEqual({
        ok: false,
        msg: 'Não é possível cancelar uma conta já paga.'
      });
    });

    it('atualiza conta no Supabase filtrando por id e empresa_id', async () => {
      const eqEmpresaMock = vi.fn().mockResolvedValue({ error: null });
      const eqIdMock = vi.fn().mockReturnValue({ eq: eqEmpresaMock });
      const updateMock = vi.fn().mockReturnValue({ eq: eqIdMock });
      const insertTabelaMock = vi.fn().mockResolvedValue({ error: null });
      const fromMock = vi.fn().mockImplementation((tabela: string) => {
        if (tabela === 'caixa' || tabela === 'auditoria_logs') {
          return { insert: insertTabelaMock };
        }
        return { update: updateMock };
      });
      sharedHelperMocks.getTenantSupabaseClient.mockReturnValue({ from: fromMock });

      const res = await cancelarContaPagar(criarSessao('DONO'), contaBase, 'Valor duplicado');

      expect(res).toEqual({
        ok: true,
        msg: 'Conta "Conta Energia" cancelada e registrada no extrato (não contabilizada).'
      });
      expect(fromMock).toHaveBeenCalledWith('contas_a_pagar');
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          forma_pagamento: 'CANCELADO',
          descricao: expect.stringContaining('[CANCELADA: Valor duplicado')
        })
      );
      expect(eqIdMock).toHaveBeenCalledWith('id', 'CP-0002');
      expect(eqEmpresaMock).toHaveBeenCalledWith('empresa_id', 'emp-1');
      expect(fromMock).toHaveBeenCalledWith('caixa');
      expect(fromMock).toHaveBeenCalledWith('auditoria_logs');
      expect(insertTabelaMock).toHaveBeenCalledWith(
        expect.objectContaining({
          empresa_id: 'emp-1',
          origem: 'CANCELADO'
        })
      );
    });
  });

  describe('registrarOuAcumularTaxaEntregaMotoboy', () => {
    it('acumula taxa em registro TXE- pendente do mesmo motoboy', async () => {
      const eqEmpSelectMock = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'TXE-001',
            empresa_id: 'emp-1',
            descricao: 'Taxa Entrega — PED-10',
            categoria: 'Taxa de Entrega',
            fornecedor: 'Carlos',
            valor: 12.5,
            vencimento: '2026-12-01',
            status: 'PENDENTE',
            forma_pagamento: 'Dinheiro'
          }
        ]
      });
      const selectMock = vi.fn().mockReturnValue({ eq: eqEmpSelectMock });

      const eqEmpUpdateMock = vi.fn().mockResolvedValue({ error: null });
      const eqIdUpdateMock = vi.fn().mockReturnValue({ eq: eqEmpUpdateMock });
      const updateMock = vi.fn().mockReturnValue({ eq: eqIdUpdateMock });

      const fromMock = vi.fn().mockReturnValue({
        select: selectMock,
        update: updateMock
      });
      const mockClient = { from: fromMock } as unknown as ReturnType<
        typeof sharedHelperMocks.getTenantSupabaseClient
      >;

      await registrarOuAcumularTaxaEntregaMotoboy(
        mockClient,
        'emp-1',
        'Carlos',
        'PED-11',
        7.5,
        '2026-12-02T14:00:00Z'
      );

      expect(updateMock).toHaveBeenCalledWith({
        valor: 20,
        descricao: 'Taxa Entrega — PED-10, PED-11',
        vencimento: '2026-12-02'
      });
      expect(eqIdUpdateMock).toHaveBeenCalledWith('id', 'TXE-001');
      expect(eqEmpUpdateMock).toHaveBeenCalledWith('empresa_id', 'emp-1');
    });

    it('cria novo registro TXE-002 quando não existe pendente para o motoboy', async () => {
      const eqEmpSelectMock = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'TXE-001',
            empresa_id: 'emp-1',
            descricao: 'Taxa Entrega — PED-10',
            categoria: 'Taxa de Entrega',
            fornecedor: 'Carlos',
            valor: 10,
            vencimento: '2026-12-01',
            status: 'PAGO',
            forma_pagamento: 'Dinheiro'
          }
        ]
      });
      const selectMock = vi.fn().mockReturnValue({ eq: eqEmpSelectMock });
      const insertMock = vi.fn().mockResolvedValue({ error: null });

      const fromMock = vi.fn().mockReturnValue({
        select: selectMock,
        insert: insertMock
      });
      const mockClient = { from: fromMock } as unknown as ReturnType<
        typeof sharedHelperMocks.getTenantSupabaseClient
      >;

      await registrarOuAcumularTaxaEntregaMotoboy(
        mockClient,
        'emp-1',
        'Carlos',
        'PED-12',
        8,
        '2026-12-02T15:00:00Z'
      );

      expect(insertMock).toHaveBeenCalledWith({
        id: 'TXE-002',
        empresa_id: 'emp-1',
        descricao: 'Taxa Entrega — PED-12',
        categoria: 'Taxa de Entrega',
        fornecedor: 'Carlos',
        valor: 8,
        vencimento: '2026-12-02',
        status: 'PENDENTE',
        forma_pagamento: 'Dinheiro'
      });
    });
  });
});
