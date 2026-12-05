import { describe, expect, it, vi } from 'vitest';
import type { Comanda, SessaoAtiva } from '../../types/domain';
import { renomearMesaComanda } from '../repositories/comandasMesaRepo';

const eqMock = vi.fn().mockReturnThis();
const updateMock = vi.fn(() => ({ eq: eqMock }));
const insertMock = vi.fn().mockResolvedValue({ error: null });

vi.mock('../repositories/sharedRepoHelpers', () => ({
  getTenantSupabaseClient: vi.fn(() => ({
    from: (tabela: string) => {
      if (tabela === 'comandas') {
        eqMock.mockReturnValueOnce({ eq: vi.fn().mockResolvedValue({ error: null }) });
        return { update: updateMock };
      }
      return { insert: insertMock };
    }
  })),
  notificarPlanilhaPosMutacao: vi.fn()
}));

const sessaoMock: SessaoAtiva = {
  token: 'tok-1',
  unidadeAtivaId: 'EMP-1',
  modoBanco: 'SUPABASE',
  unidades: [],
  empresa: {
    id: 'EMP-1',
    grupo_id: 'GRP-1',
    tipo: 'MATRIZ',
    nome: 'Restaurante Teste',
    dono_nome: 'Dono',
    cnpj: '',
    telefone: '',
    cidade: 'SP',
    chave_pix: '',
    drive_folder_id: '',
    planilha_espelho_id: '',
    plano: 'PRO',
    status_assinatura: 'ATIVO',
    setup_concluido: true
  },
  usuario: {
    id: 'USR-1',
    empresa_id: 'EMP-1',
    grupo_id: 'GRP-1',
    username: 'garcom',
    nome: 'Carlos',
    email: '',
    perfil: 'VENDEDOR',
    ativo: true
  }
};

const comandaMock: Comanda = {
  id: 'CMD-1',
  empresa_id: 'EMP-1',
  pedido: '0012',
  cliente: 'Mesa 04',
  status: 'ABERTA',
  data_abertura: '2026-12-05T18:00:00Z',
  total: 80,
  pago: 20,
  saldo: 60,
  operador: 'garcom',
  itens: []
};

describe('renomearMesaComanda', () => {
  it('bloqueia troca de mesa em comanda já paga', async () => {
    const res = await renomearMesaComanda(
      sessaoMock,
      { ...comandaMock, status: 'PAGA' },
      'Mesa 10'
    );
    expect(res.ok).toBe(false);
  });

  it('bloqueia nome vazio ou idêntico ao atual', async () => {
    const vazio = await renomearMesaComanda(sessaoMock, comandaMock, '   ');
    expect(vazio.ok).toBe(false);

    const igual = await renomearMesaComanda(sessaoMock, comandaMock, 'Mesa 04');
    expect(igual.ok).toBe(false);
  });

  it('atualiza mesa no Supabase com filtro por id e empresa_id e registra auditoria', async () => {
    const res = await renomearMesaComanda(sessaoMock, comandaMock, 'mesa 10 - joao');
    expect(res.ok).toBe(true);
    expect(res.nomeAtualizado).toBe('Mesa 10 - Joao');
    expect(updateMock).toHaveBeenCalledWith({ cliente: 'Mesa 10 - Joao' });
    expect(insertMock).toHaveBeenCalledTimes(1);
  });
});
