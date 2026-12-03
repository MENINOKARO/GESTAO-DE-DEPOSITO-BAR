import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessaoAtiva } from '../../types/domain';

const mockUpdate = vi.fn();
const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
const mockConfigUpsert = vi.fn().mockResolvedValue({ error: null });

vi.mock('../repositories/sharedRepoHelpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../repositories/sharedRepoHelpers')>();
  return {
    ...actual,
    salvarConfigsExtrasLocal: vi.fn(),
    notificarPlanilhaPosMutacao: vi.fn(),
    registrarWebappUrlEmpresa: vi.fn(),
    getTenantSupabaseClient: vi.fn(() => ({
      from: (table: string) => {
        if (table === 'empresas') {
          return {
            update: (payload: Record<string, unknown>) => {
              mockUpdate(payload);
              return { eq: mockUpdateEq };
            }
          };
        }
        return { upsert: mockConfigUpsert };
      }
    }))
  };
});

import { salvarConfiguracoesEmpresa } from '../repositories/configEmpresaRepo';

const sessaoTeste: SessaoAtiva = {
  token: 'tok-cfg-1',
  usuario: {
    id: 'usr-1',
    empresa_id: 'EMP-MATRIZ-DEFAULT',
    grupo_id: 'GRP-1',
    username: 'admin',
    nome: 'Admin',
    email: 'admin@teste.com',
    perfil: 'ADMIN',
    ativo: true
  },
  empresa: {
    id: 'EMP-MATRIZ-DEFAULT',
    grupo_id: 'GRP-1',
    tipo: 'MATRIZ',
    nome: 'Depósito Karo',
    dono_nome: 'Dono',
    cnpj: '',
    telefone: '',
    cidade: '',
    chave_pix: '',
    drive_folder_id: 'fld-antiga',
    planilha_espelho_id: 'sheet-antiga',
    plano: 'PRO',
    status_assinatura: 'ATIVO',
    setup_concluido: true
  },
  unidades: [
    { id: 'EMP-MATRIZ-DEFAULT', nome: 'Depósito Karo', tipo: 'MATRIZ', grupo_id: 'GRP-1', ehMatriz: true }
  ],
  unidadeAtivaId: 'EMP-MATRIZ-DEFAULT',
  modoBanco: 'SUPABASE'
};

describe('configEmpresaRepo - salvarConfiguracoesEmpresa', () => {
  beforeEach(() => {
    mockUpdate.mockClear();
    mockUpdateEq.mockClear();
    mockConfigUpsert.mockClear();
  });

  it('limpa planilha_espelho_id e SPREADSHEET_URL quando spreadsheetUrl é salvo em branco', async () => {
    const res = await salvarConfiguracoesEmpresa(
      sessaoTeste,
      { nome: 'Depósito Karo' },
      { spreadsheetUrl: '', driveUrl: '' }
    );
    expect(res.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        planilha_espelho_id: '',
        drive_folder_id: ''
      })
    );
  });
});
