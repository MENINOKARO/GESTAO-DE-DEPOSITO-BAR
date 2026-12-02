import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  executarComLog,
  limparLogsOperacionais,
  obterLogsOperacionais,
  registrarErroOperacional
} from '../loggerService';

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

describe('loggerService', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    limparLogsOperacionais();
  });

  it('registra erro de instância Error com empresaId da sessão ativa', () => {
    localStorage.setItem(
      'gn360_sessao_v2',
      JSON.stringify({ unidadeAtivaId: 'EMP-99' })
    );

    const evento = registrarErroOperacional(
      'pdv.fechar',
      new Error('Falha ao gravar venda'),
      { comandaId: 'CMD-10' },
      'aviso'
    );

    expect(evento.contexto).toBe('pdv.fechar');
    expect(evento.empresaId).toBe('EMP-99');
    expect(evento.mensagem).toBe('Falha ao gravar venda');
    expect(evento.stack).toBeTruthy();
    expect(evento.nivel).toBe('aviso');
    expect(localStorage.getItem('gn360_logs_criticos')).toBeNull();
  });

  it('persiste erros críticos no localStorage com limite de 40 itens', () => {
    for (let i = 1; i <= 45; i++) {
      registrarErroOperacional('sync.critico', `Erro #${i}`, { empresaId: 'EMP-1' }, 'critico');
    }

    const raw = localStorage.getItem('gn360_logs_criticos');
    expect(raw).toBeTruthy();
    const persistidos = JSON.parse(raw!) as Array<{ mensagem: string }>;
    expect(persistidos).toHaveLength(40);
    expect(persistidos[0]?.mensagem).toBe('Erro #45');
    expect(persistidos[39]?.mensagem).toBe('Erro #6');
  });

  it('mantém buffer circular em memória limitado a 100 eventos mais recentes', () => {
    for (let i = 1; i <= 115; i++) {
      registrarErroOperacional('ctx.buffer', `Evento ${i}`, { empresaId: 'EMP-1' }, 'aviso');
    }

    const logs = obterLogsOperacionais();
    expect(logs).toHaveLength(100);
    expect(logs[0]?.mensagem).toBe('Evento 115');
    expect(logs[99]?.mensagem).toBe('Evento 16');
  });

  it('limpa buffer em memória e localStorage ao chamar limparLogsOperacionais', () => {
    registrarErroOperacional('ctx.teste', new Error('Boom'), undefined, 'critico');
    expect(obterLogsOperacionais()).toHaveLength(1);
    expect(localStorage.getItem('gn360_logs_criticos')).not.toBeNull();

    limparLogsOperacionais();

    expect(obterLogsOperacionais()).toHaveLength(0);
    expect(localStorage.getItem('gn360_logs_criticos')).toBeNull();
  });

  it('executarComLog retorna valor em sucesso e fallback em exceção', async () => {
    const sucesso = await executarComLog('ctx.ok', async () => 42, 0);
    expect(sucesso).toBe(42);
    expect(obterLogsOperacionais()).toHaveLength(0);

    const falha = await executarComLog(
      'ctx.fail',
      async () => {
        throw new Error('Timeout');
      },
      'FALLBACK',
      { empresaId: 'EMP-2' },
      'critico'
    );

    expect(falha).toBe('FALLBACK');
    const logs = obterLogsOperacionais();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.contexto).toBe('ctx.fail');
    expect(logs[0]?.mensagem).toBe('Timeout');
    expect(logs[0]?.nivel).toBe('critico');
  });
});
