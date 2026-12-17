import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Produto, SessaoAtiva } from '../../types/domain';

const mockDelete = vi.fn();
const mockDeleteEqId = vi.fn();
const mockDeleteEqEmp = vi.fn();
const mockAuditoriaInsert = vi.fn();
const mockNotificarItemPlanilha = vi.fn();
const mockNotificarPlanilhaCompleta = vi.fn();

vi.mock('../repositories/sharedRepoHelpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../repositories/sharedRepoHelpers')>();
  return {
    ...actual,
    notificarPlanilhaPosMutacao: (...args: unknown[]) => mockNotificarPlanilhaCompleta(...args),
    notificarItemPlanilhaPosMutacao: (...args: unknown[]) => mockNotificarItemPlanilha(...args),
    lerChaveConfigSaas: vi.fn(async () => ({})),
    gravarChaveConfigSaas: vi.fn(async () => undefined),
    getTenantSupabaseClient: vi.fn(() => ({
      from: (table: string) => {
        if (table === 'produtos') {
          return {
            delete: () => {
              mockDelete();
              return {
                eq: (col1: string, val1: string) => {
                  mockDeleteEqId(col1, val1);
                  return {
                    eq: async (col2: string, val2: string) => {
                      mockDeleteEqEmp(col2, val2);
                      return { error: null };
                    }
                  };
                }
              };
            }
          };
        }
        if (table === 'auditoria_logs') {
          return {
            insert: async (row: Record<string, unknown>) => {
              mockAuditoriaInsert(row);
              return { error: null };
            }
          };
        }
        return {};
      }
    }))
  };
});

import { avaliarExclusaoProduto, excluirProduto } from '../repositories/estoqueRepo';

function criarSessao(perfil: SessaoAtiva['usuario']['perfil']): SessaoAtiva {
  return {
    token: 'tok-123',
    unidadeAtivaId: 'EMP01',
    modoBanco: 'SUPABASE',
    unidades: [],
    empresa: {
      id: 'EMP01',
      grupo_id: 'GRP01',
      tipo: 'MATRIZ',
      nome: 'Empresa Teste',
      dono_nome: 'Dono Teste',
      cnpj: '00000000000100',
      telefone: '71999999999',
      cidade: 'Salvador',
      chave_pix: '',
      drive_folder_id: '',
      planilha_espelho_id: '',
      plano: 'PRO',
      status_assinatura: 'ATIVO',
      valido_ate: '2099-12-31',
      setup_concluido: true
    },
    usuario: {
      id: 'USR01',
      empresa_id: 'EMP01',
      grupo_id: 'GRP01',
      nome: 'Usuário Teste',
      username: 'usuario.teste',
      email: 'teste@empresa.com',
      perfil,
      ativo: true
    }
  };
}

function criarProduto(overrides: Partial<Produto> = {}): Produto {
  return {
    id: 'PRD001',
    empresa_id: 'EMP01',
    nome: 'Cerveja Pilsen 600ml',
    categoria: 'Bebidas',
    marca: 'Marca Teste',
    volume: '600ml',
    preco_venda: 12,
    estoque_minimo: 5,
    custo_medio: 7,
    margem_pct: 71.43,
    preco_sugerido: 12,
    estoque_atual: 0,
    ativo: true,
    ...overrides
  };
}

describe('Exclusão de produtos pelo Dono', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('avalia corretamente produto zerado, vencido e com estoque válido', () => {
    expect(avaliarExclusaoProduto({ estoque_atual: 0 })).toMatchObject({
      permitido: true,
      zerado: true,
      motivo: 'ZERADO'
    });

    expect(avaliarExclusaoProduto({ estoque_atual: 10, data_validade: '2020-01-01' })).toMatchObject({
      permitido: true,
      vencido: true,
      motivo: 'VENCIDO'
    });

    expect(avaliarExclusaoProduto({ estoque_atual: 10, data_validade: '2099-12-31' })).toMatchObject({
      permitido: false,
      zerado: false,
      vencido: false,
      motivo: 'POSSUI_ESTOQUE'
    });
  });

  it('bloqueia exclusão para perfis diferentes de DONO', async () => {
    const res = await excluirProduto(criarSessao('GERENTE'), criarProduto({ estoque_atual: 0 }));
    expect(res.ok).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('bloqueia exclusão para DONO quando produto possui estoque e não está vencido', async () => {
    const res = await excluirProduto(
      criarSessao('DONO'),
      criarProduto({ estoque_atual: 8, data_validade: '2099-12-31' })
    );
    expect(res.ok).toBe(false);
    expect(res.msg).toContain('8 unidade(s)');
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('permite DONO excluir produto zerado e filtra por id + empresa_id', async () => {
    const res = await excluirProduto(criarSessao('DONO'), criarProduto({ estoque_atual: 0 }));
    expect(res.ok).toBe(true);
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDeleteEqId).toHaveBeenCalledWith('id', 'PRD001');
    expect(mockDeleteEqEmp).toHaveBeenCalledWith('empresa_id', 'EMP01');
    expect(mockAuditoriaInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        empresa_id: 'EMP01',
        acao: 'EXCLUSAO_PRODUTO'
      })
    );
    expect(mockNotificarPlanilhaCompleta).not.toHaveBeenCalled();
    expect(mockNotificarItemPlanilha).toHaveBeenCalledWith(
      expect.objectContaining({ unidadeAtivaId: 'EMP01' }),
      {
        entidade: 'produto',
        operacao: 'delete',
        itemId: 'PRD001',
        dados: { id: 'PRD001', nome: 'Cerveja Pilsen 600ml' }
      }
    );
  });

  it('permite DONO excluir produto com estoque quando estiver vencido', async () => {
    const res = await excluirProduto(
      criarSessao('DONO'),
      criarProduto({ estoque_atual: 5, data_validade: '2020-01-01' })
    );
    expect(res.ok).toBe(true);
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });
});
