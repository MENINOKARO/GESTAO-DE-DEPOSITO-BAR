import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessaoAtiva } from '../../types/domain';

const mockRpc = vi.fn();

vi.mock('../supabaseClient', () => ({
  getSupabaseClient: vi.fn(() => ({ rpc: mockRpc })),
  isSupabaseConfigured: vi.fn(() => true),
  setSupabaseTenantHeaders: vi.fn()
}));

import {
  LAST_ACTIVITY_STORAGE_KEY,
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_LOCAL_KEY,
  limparSessaoLocal,
  recuperarSessaoLocal,
  registrarAtividadeUsuarioLocal,
  renovarAtividadeSessaoServidor,
  revogarSessaoAtual,
  salvarSessaoLocal,
  sessaoExpirouPorInatividade
} from '../repositories/authRepo';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    }
  };
}

const sessaoTeste: SessaoAtiva = {
  token: 'GN360_tok_idle_test',
  usuario: {
    id: 'USR-1',
    empresa_id: 'EMP-1',
    grupo_id: 'GRP-1',
    username: 'operador',
    nome: 'Operador Teste',
    email: 'op@teste.com',
    perfil: 'VENDEDOR',
    ativo: true
  },
  empresa: {
    id: 'EMP-1',
    grupo_id: 'GRP-1',
    tipo: 'MATRIZ',
    nome: 'Loja Teste',
    dono_nome: 'Dono',
    cnpj: '',
    telefone: '',
    cidade: '',
    chave_pix: '',
    drive_folder_id: '',
    planilha_espelho_id: '',
    plano: 'PRO',
    status_assinatura: 'ATIVO',
    setup_concluido: true
  },
  unidades: [
    { id: 'EMP-1', nome: 'Loja Teste', tipo: 'MATRIZ', grupo_id: 'GRP-1', ehMatriz: true }
  ],
  unidadeAtivaId: 'EMP-1',
  modoBanco: 'SUPABASE'
};

describe('sessionIdleTimeout - inatividade de 30 minutos e revogação/renovação', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mantém sessão válida abaixo de 30 min e expira em >= 30 min', () => {
    const base = 1_700_000_000_000;
    registrarAtividadeUsuarioLocal(base);

    expect(sessaoExpirouPorInatividade(base + SESSION_IDLE_TIMEOUT_MS - 1000)).toBe(false);
    expect(sessaoExpirouPorInatividade(base + SESSION_IDLE_TIMEOUT_MS)).toBe(true);
    expect(sessaoExpirouPorInatividade(base + SESSION_IDLE_TIMEOUT_MS + 60_000)).toBe(true);
  });

  it('recuperarSessaoLocal limpa e retorna null quando a sessão passou de 30 min sem atividade', () => {
    salvarSessaoLocal(sessaoTeste, true);
    expect(recuperarSessaoLocal()?.token).toBe('GN360_tok_idle_test');

    // Simula última atividade há 31 minutos
    localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now() - SESSION_IDLE_TIMEOUT_MS - 60_000));

    expect(recuperarSessaoLocal()).toBeNull();
    expect(localStorage.getItem(SESSION_LOCAL_KEY)).toBeNull();
    expect(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)).toBeNull();
  });

  it('limparSessaoLocal remove tanto o token quanto o timestamp de última atividade', () => {
    salvarSessaoLocal(sessaoTeste, true);
    expect(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)).not.toBeNull();

    limparSessaoLocal();
    expect(localStorage.getItem(SESSION_LOCAL_KEY)).toBeNull();
    expect(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)).toBeNull();
  });

  it('revogarSessaoAtual chama RPC revogar_sessao_usuario com o token da sessão', async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true, revogada: true }, error: null });

    await revogarSessaoAtual(sessaoTeste);

    expect(mockRpc).toHaveBeenCalledWith('revogar_sessao_usuario', {
      p_token: 'GN360_tok_idle_test'
    });
  });

  it('renovarAtividadeSessaoServidor chama RPC renovar_sessao_atividade e sinaliza expirada', async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true, expirada: false }, error: null });
    const resAtiva = await renovarAtividadeSessaoServidor(sessaoTeste);
    expect(resAtiva).toEqual({ ok: true, expirada: false });
    expect(mockRpc).toHaveBeenCalledWith('renovar_sessao_atividade', {
      p_token: 'GN360_tok_idle_test'
    });

    mockRpc.mockResolvedValueOnce({ data: { ok: false, expirada: true }, error: null });
    const resExpirada = await renovarAtividadeSessaoServidor(sessaoTeste);
    expect(resExpirada).toEqual({ ok: false, expirada: true });
  });
});
