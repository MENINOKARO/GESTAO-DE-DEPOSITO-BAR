import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comanda, SessaoAtiva } from '../../types/domain';
import {
  carregarMesasUnidadeLocal,
  salvarMesasUnidade,
  trocarMesaComanda
} from '../repositories/comandasMesaRepo';

let abertasMock: Array<{ id: string; pedido: string; cliente: string; mesa: string }> = [];

const eqUpdate2 = vi.fn().mockResolvedValue({ error: null });
const eqUpdate1 = vi.fn(() => ({ eq: eqUpdate2 }));
const updateMock = vi.fn(() => ({ eq: eqUpdate1 }));
const upsertMock = vi.fn().mockResolvedValue({ error: null });
const insertMock = vi.fn().mockResolvedValue({ error: null });

vi.mock('../repositories/sharedRepoHelpers', () => ({
  getTenantSupabaseClient: vi.fn(() => ({
    from: (tabela: string) => {
      if (tabela === 'comandas') {
        return {
          select: () => ({
            eq: () => ({
              eq: vi.fn().mockResolvedValue({ data: abertasMock })
            })
          }),
          update: updateMock
        };
      }
      if (tabela === 'config') {
        return { upsert: upsertMock };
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
  cliente: 'João Silva',
  mesa: 'Mesa 04',
  status: 'ABERTA',
  data_abertura: '2026-12-05T18:00:00Z',
  total: 80,
  pago: 20,
  saldo: 60,
  operador: 'garcom',
  itens: []
};

describe('comandasMesaRepo (Mesa separada do Cliente)', () => {
  beforeEach(() => {
    abertasMock = [];
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      }
    });
    vi.clearAllMocks();
  });

  it('bloqueia troca de mesa em comanda já paga ou para a mesma mesa', async () => {
    const paga = await trocarMesaComanda(
      sessaoMock,
      { ...comandaMock, status: 'PAGA' },
      'Mesa 10'
    );
    expect(paga.ok).toBe(false);

    const igual = await trocarMesaComanda(sessaoMock, comandaMock, 'Mesa 04');
    expect(igual.ok).toBe(false);
  });

  it('impede mover comanda para uma mesa já ocupada por outro cliente', async () => {
    abertasMock = [
      { id: 'CMD-2', pedido: '0015', cliente: 'Maria Souza', mesa: 'Mesa 10' }
    ];
    const res = await trocarMesaComanda(sessaoMock, comandaMock, 'mesa 10');
    expect(res.ok).toBe(false);
    expect(res.msg).toContain('já está ocupada');
    expect(res.msg).toContain('Maria Souza');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('altera apenas a mesa no Supabase preservando o nome do cliente e registra auditoria', async () => {
    const res = await trocarMesaComanda(sessaoMock, comandaMock, 'mesa 10');
    expect(res.ok).toBe(true);
    expect(res.mesaAtualizada).toBe('Mesa 10');
    expect(updateMock).toHaveBeenCalledWith({ mesa: 'Mesa 10' });
    expect(insertMock).toHaveBeenCalledTimes(1);
  });

  it('salva e carrega o cadastro de mesas da unidade', async () => {
    const res = await salvarMesasUnidade(sessaoMock, ['mesa 01', 'mesa 02', 'mesa 01']);
    expect(res.ok).toBe(true);
    expect(res.mesas).toEqual(['Mesa 01', 'Mesa 02']);
    expect(carregarMesasUnidadeLocal('EMP-1')).toEqual(['Mesa 01', 'Mesa 02']);
    expect(upsertMock).toHaveBeenCalledTimes(1);
  });
});
