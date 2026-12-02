import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessaoAtiva } from '../../types/domain';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    }
  };
}

const supabaseMocks = vi.hoisted(() => ({
  getSupabaseClient: vi.fn(),
  isSupabaseConfigured: vi.fn(() => true),
  setSupabaseTenantHeaders: vi.fn()
}));

vi.mock('../supabaseClient', () => supabaseMocks);

import {
  autenticarUsuario,
  limparSessaoLocal,
  recuperarSessaoLocal,
  salvarSessaoLocal
} from '../repositories/authRepo';

const SESSAO_EXEMPLO: SessaoAtiva = {
  token: 'tok-123',
  usuario: {
    id: 'usr-1',
    empresa_id: 'emp-1',
    grupo_id: 'grp-1',
    nome: 'Maria Silva',
    username: 'maria',
    email: 'maria@empresa.com',
    perfil: 'DONO',
    ativo: true
  },
  empresa: {
    id: 'emp-1',
    grupo_id: 'grp-1',
    tipo: 'MATRIZ',
    nome: 'Empresa Teste',
    dono_nome: 'Maria Silva',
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
  unidades: [
    { id: 'emp-1', nome: 'Empresa Teste', tipo: 'MATRIZ', grupo_id: 'grp-1', ehMatriz: true }
  ],
  unidadeAtivaId: 'emp-1',
  modoBanco: 'SUPABASE'
};

describe('authRepo', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    supabaseMocks.isSupabaseConfigured.mockReturnValue(true);
    supabaseMocks.getSupabaseClient.mockReset();
    supabaseMocks.setSupabaseTenantHeaders.mockReset();
  });

  describe('salvarSessaoLocal / recuperarSessaoLocal / limparSessaoLocal', () => {
    it('salva em localStorage quando lembrar=true e remove de sessionStorage', () => {
      sessionStorage.setItem('gn360_session_v2', 'antigo');
      salvarSessaoLocal(SESSAO_EXEMPLO, true);

      expect(localStorage.getItem('gn360_session_v2')).toContain('tok-123');
      expect(sessionStorage.getItem('gn360_session_v2')).toBeNull();
    });

    it('salva em sessionStorage quando lembrar=false e remove de localStorage', () => {
      localStorage.setItem('gn360_session_v2', 'antigo');
      salvarSessaoLocal(SESSAO_EXEMPLO, false);

      expect(sessionStorage.getItem('gn360_session_v2')).toContain('tok-123');
      expect(localStorage.getItem('gn360_session_v2')).toBeNull();
    });

    it('recupera sessão SUPABASE válida e configura headers do tenant', () => {
      salvarSessaoLocal(SESSAO_EXEMPLO, true);
      const recuperada = recuperarSessaoLocal();

      expect(recuperada).toEqual(SESSAO_EXEMPLO);
      expect(supabaseMocks.setSupabaseTenantHeaders).toHaveBeenCalledWith('tok-123', 'emp-1');
    });

    it('descarta sessão LOCAL quando Supabase está configurado', () => {
      salvarSessaoLocal({ ...SESSAO_EXEMPLO, modoBanco: 'LOCAL' }, true);
      const recuperada = recuperarSessaoLocal();

      expect(recuperada).toBeNull();
      expect(localStorage.getItem('gn360_session_v2')).toBeNull();
    });

    it('retorna null sem crash quando JSON armazenado está corrompido', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      localStorage.setItem('gn360_session_v2', '{json-invalido');

      const recuperada = recuperarSessaoLocal();
      expect(recuperada).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it('limpa ambos storages e reseta headers ao chamar limparSessaoLocal', () => {
      localStorage.setItem('gn360_session_v2', 'a');
      sessionStorage.setItem('gn360_session_v2', 'b');

      limparSessaoLocal();

      expect(localStorage.getItem('gn360_session_v2')).toBeNull();
      expect(sessionStorage.getItem('gn360_session_v2')).toBeNull();
      expect(supabaseMocks.setSupabaseTenantHeaders).toHaveBeenCalledWith('', '');
    });
  });

  describe('autenticarUsuario', () => {
    it('rejeita login ou senha vazios sem chamar RPC', async () => {
      const res = await autenticarUsuario('   ', '', false);
      expect(res).toEqual({ ok: false, msg: 'Informe usuário e senha.' });
      expect(supabaseMocks.getSupabaseClient).not.toHaveBeenCalled();
    });

    it('autentica via RPC autenticar_usuario com sucesso e persiste sessão', async () => {
      const rpcMock = vi.fn().mockResolvedValue({
        data: {
          ok: true,
          token: 'tok-rpc-999',
          usuario: SESSAO_EXEMPLO.usuario,
          empresa: SESSAO_EXEMPLO.empresa,
          unidades: [{ id: 'emp-1', nome: 'Empresa Teste', tipo: 'MATRIZ', eh_matriz: true }]
        },
        error: null
      });
      supabaseMocks.getSupabaseClient.mockReturnValue({ rpc: rpcMock });

      const res = await autenticarUsuario('  Maria  ', '123456', true);

      expect(res.ok).toBe(true);
      expect(res.sessao?.token).toBe('tok-rpc-999');
      expect(res.sessao?.modoBanco).toBe('SUPABASE');
      expect(res.sessao?.unidades[0]?.ehMatriz).toBe(true);
      expect(rpcMock).toHaveBeenCalledWith('autenticar_usuario', {
        p_login: 'maria',
        p_senha: '123456',
        p_empresa_id: null
      });
      expect(supabaseMocks.setSupabaseTenantHeaders).toHaveBeenCalledWith('tok-rpc-999', 'emp-1');
      expect(localStorage.getItem('gn360_session_v2')).toContain('tok-rpc-999');
    });

    it('retorna erro de credenciais sem crash quando RPC recusa login', async () => {
      const rpcMock = vi.fn().mockResolvedValue({
        data: { ok: false, msg: 'Usuário ou senha incorretos.' },
        error: null
      });
      supabaseMocks.getSupabaseClient.mockReturnValue({ rpc: rpcMock });

      const res = await autenticarUsuario('maria', 'errada', false);

      expect(res).toEqual({ ok: false, msg: 'Usuário ou senha incorretos.' });
      expect(localStorage.getItem('gn360_session_v2')).toBeNull();
      expect(sessionStorage.getItem('gn360_session_v2')).toBeNull();
    });

    it('captura exceção de rede no RPC sem crash', async () => {
      const rpcMock = vi.fn().mockRejectedValue(new Error('Falha de rede simulada'));
      supabaseMocks.getSupabaseClient.mockReturnValue({ rpc: rpcMock });

      const res = await autenticarUsuario('maria', '123456', false);

      expect(res).toEqual({ ok: false, msg: 'Falha de rede simulada' });
    });
  });
});
