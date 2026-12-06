import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessaoAtiva, Usuario } from '../../types/domain';

const mockUpdate = vi.fn();
const mockUpdateEqId = vi.fn();
const mockUpdateEqEmp = vi.fn();
const mockUpdateSelect = vi.fn();
const mockSessoesDelete = vi.fn();
const mockSessoesDeleteEq = vi.fn();
const mockAuditoriaInsert = vi.fn();

vi.mock('../repositories/sharedRepoHelpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../repositories/sharedRepoHelpers')>();
  return {
    ...actual,
    notificarPlanilhaPosMutacao: vi.fn(),
    getTenantSupabaseClient: vi.fn(() => ({
      from: (table: string) => {
        if (table === 'usuarios') {
          return {
            update: (payload: Record<string, unknown>) => {
              mockUpdate(payload);
              return {
                eq: (col1: string, val1: string) => {
                  mockUpdateEqId(col1, val1);
                  return {
                    eq: (col2: string, val2: string) => {
                      mockUpdateEqEmp(col2, val2);
                      return {
                        select: (cols: string) => mockUpdateSelect(cols)
                      };
                    }
                  };
                }
              };
            }
          };
        }
        if (table === 'sessoes') {
          return {
            delete: () => {
              mockSessoesDelete();
              return {
                eq: (col: string, val: string) => mockSessoesDeleteEq(col, val)
              };
            }
          };
        }
        if (table === 'auditoria_logs') {
          return {
            insert: (row: Record<string, unknown>) => mockAuditoriaInsert(row)
          };
        }
        return {};
      }
    }))
  };
});

import { alternarStatusUsuario } from '../repositories/clientesEquipeRepo';

const sessaoAdmin: SessaoAtiva = {
  token: 'tok-admin-1',
  usuario: {
    id: 'USR-ADMIN-1',
    empresa_id: 'EMP-MATRIZ-DEFAULT',
    grupo_id: 'GRP-1',
    username: 'master',
    nome: 'Master',
    email: 'master@teste.com',
    perfil: 'ADMIN',
    ativo: true
  },
  empresa: {
    id: 'EMP-MATRIZ-DEFAULT',
    grupo_id: 'GRP-1',
    tipo: 'MATRIZ',
    nome: 'Matriz',
    dono_nome: 'Master',
    cnpj: '',
    telefone: '',
    cidade: '',
    chave_pix: '',
    drive_folder_id: '',
    planilha_espelho_id: '',
    plano: 'ENTERPRISE',
    status_assinatura: 'ATIVO',
    setup_concluido: true
  },
  unidades: [
    { id: 'EMP-MATRIZ-DEFAULT', nome: 'Matriz', tipo: 'MATRIZ', grupo_id: 'GRP-1', ehMatriz: true }
  ],
  unidadeAtivaId: 'EMP-MATRIZ-DEFAULT',
  modoBanco: 'SUPABASE'
};

const usuarioOutraEmpresa: Usuario = {
  id: 'USR-FILIAL-99',
  empresa_id: 'EMP-CLIENTE-02',
  grupo_id: 'GRP-02',
  username: 'joao',
  nome: 'João Vendedor',
  email: 'joao@cliente2.com',
  perfil: 'VENDEDOR',
  ativo: true
};

describe('clientesEquipeRepo - alternarStatusUsuario (Master / bloqueio)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateSelect.mockResolvedValue({ data: [{ id: 'USR-FILIAL-99' }], error: null });
    mockSessoesDeleteEq.mockResolvedValue({ error: null });
    mockAuditoriaInsert.mockResolvedValue({ error: null });
  });

  it('permite ao Master bloquear usuário de outra empresa usando usuarioAlvo.empresa_id e derrubando sessões', async () => {
    const res = await alternarStatusUsuario(sessaoAdmin, usuarioOutraEmpresa);

    expect(res.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({ ativo: false });
    expect(mockUpdateEqId).toHaveBeenCalledWith('id', 'USR-FILIAL-99');
    expect(mockUpdateEqEmp).toHaveBeenCalledWith('empresa_id', 'EMP-CLIENTE-02');
    expect(mockUpdateSelect).toHaveBeenCalledWith('id');
    expect(mockSessoesDelete).toHaveBeenCalledTimes(1);
    expect(mockSessoesDeleteEq).toHaveBeenCalledWith('usuario_id', 'USR-FILIAL-99');
    expect(mockAuditoriaInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        empresa_id: 'EMP-CLIENTE-02',
        acao: 'USUARIO_BLOQUEADO'
      })
    );
  });

  it('impede auto-bloqueio do próprio usuário logado (Master)', async () => {
    const res = await alternarStatusUsuario(sessaoAdmin, sessaoAdmin.usuario);

    expect(res.ok).toBe(false);
    expect(res.msg).toContain('próprio usuário');
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockSessoesDelete).not.toHaveBeenCalled();
  });

  it('impede perfil não-ADMIN de bloquear um usuário ADMIN', async () => {
    const sessaoDono: SessaoAtiva = {
      ...sessaoAdmin,
      usuario: { ...usuarioOutraEmpresa, perfil: 'DONO' },
      unidadeAtivaId: 'EMP-CLIENTE-02'
    };
    const res = await alternarStatusUsuario(sessaoDono, sessaoAdmin.usuario);

    expect(res.ok).toBe(false);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('retorna erro quando o UPDATE no Supabase afeta 0 linhas (sem falso positivo)', async () => {
    mockUpdateSelect.mockResolvedValueOnce({ data: [], error: null });

    const res = await alternarStatusUsuario(sessaoAdmin, usuarioOutraEmpresa);

    expect(res.ok).toBe(false);
    expect(res.msg).toContain('Nenhum usuário foi atualizado');
    expect(mockSessoesDelete).not.toHaveBeenCalled();
  });
});
