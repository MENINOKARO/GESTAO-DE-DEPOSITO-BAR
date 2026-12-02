import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  executarComLog,
  limparLogsOperacionais,
  obterLogsOperacionais,
  registrarErroOperacional
} from '../loggerService';
import {
  buildUnidadesResumo,
  calcularProximoNumeroSequencial,
  carregarConfigsExtrasLocal,
  formatarCodigoPedidoPadrao,
  gravarChaveConfigSaas,
  lerChaveConfigSaas,
  normalizarNomeClienteChave,
  normalizarTelefoneDigitos,
  recuperarSessaoLocal,
  salvarConfigsExtrasLocal,
  salvarSessaoLocal,
  limparSessaoLocal
} from '../repositories/sharedRepoHelpers';
import { localFolderService } from '../localFolderService';
import {
  conectarImpressoraBluetooth,
  conectarImpressoraSerialCom,
  desconectarImpressoraTermica,
  getStatusImpressoraBluetooth,
  imprimirHtmlTermico
} from '../thermalPrintService';
import type { Empresa, SessaoAtiva, Usuario } from '../../types/domain';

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

function makeSessao(modoBanco: 'LOCAL' | 'SUPABASE' = 'LOCAL'): SessaoAtiva {
  const empresa: Empresa = {
    id: 'EMP-1',
    grupo_id: 'GRP-1',
    nome: 'Depósito Teste',
    tipo: 'MATRIZ',
    dono_nome: 'Admin',
    cnpj: '',
    telefone: '',
    cidade: '',
    chave_pix: '',
    drive_folder_id: '',
    planilha_espelho_id: '',
    plano: 'PRO',
    status_assinatura: 'ATIVO',
    valido_ate: '2099-12-31',
    setup_concluido: true
  };
  const usuario: Usuario = {
    id: 'USR-0001',
    empresa_id: 'EMP-1',
    grupo_id: 'GRP-1',
    username: 'admin',
    nome: 'Admin',
    email: 'admin@teste.com',
    perfil: 'DONO',
    ativo: true
  };
  return {
    token: 'tok-123',
    usuario,
    empresa,
    unidadeAtivaId: 'EMP-1',
    unidades: [{ id: 'EMP-1', nome: 'Depósito Teste', tipo: 'MATRIZ', grupo_id: 'GRP-1', ehMatriz: true }],
    modoBanco
  };
}

function setupWebGlobals(opts?: { withElectronApi?: boolean; userAgent?: string }) {
  const localStorageMock = createMemoryStorage();
  const sessionStorageMock = createMemoryStorage();
  const listeners = new Map<string, Array<(ev: Event) => void>>();

  const winMock: Record<string, unknown> = {
    dispatchEvent: vi.fn((ev: Event) => {
      const list = listeners.get(ev.type) || [];
      for (const fn of list) fn(ev);
      return !ev.defaultPrevented;
    }),
    addEventListener: (type: string, fn: (ev: Event) => void) => {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    }
  };

  if (opts?.withElectronApi) {
    winMock.electronAPI = {
      platform: 'win32',
      getVersion: vi.fn().mockResolvedValue('2.0.1')
    };
  }

  vi.stubGlobal('window', winMock);
  vi.stubGlobal('localStorage', localStorageMock);
  vi.stubGlobal('sessionStorage', sessionStorageMock);
  vi.stubGlobal('navigator', {
    userAgent: opts?.userAgent ?? 'Mozilla/5.0'
  });

  return { winMock, localStorageMock, sessionStorageMock };
}

beforeEach(() => {
  vi.restoreAllMocks();
  limparLogsOperacionais();
});

afterEach(async () => {
  await desconectarImpressoraTermica();
  vi.unstubAllGlobals();
});

describe('loggerService - contrato multiplataforma', () => {
  it('funciona sem window/localStorage (SSR ou ambiente headless)', async () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('localStorage', undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const ev = registrarErroOperacional('teste.headless', new Error('Falha simulada'));
    expect(ev.empresaId).toBe('N/A');
    expect(ev.mensagem).toBe('Falha simulada');

    const fallback = await executarComLog(
      'teste.executarComLog',
      async () => {
        throw { msg: 'Erro objeto' };
      },
      ['fallback']
    );
    expect(fallback).toEqual(['fallback']);
    expect(obterLogsOperacionais().length).toBeGreaterThanOrEqual(2);
    warnSpy.mockRestore();
  });

  it('persiste erros críticos no localStorage em ambiente Web/Electron', () => {
    const { localStorageMock } = setupWebGlobals({ withElectronApi: true });
    localStorageMock.setItem('gn360_sessao_v2', JSON.stringify({ unidadeAtivaId: 'EMP-99' }));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ev = registrarErroOperacional('teste.critico', { erro: 'Falha crítica' }, undefined, 'critico');
    expect(ev.empresaId).toBe('EMP-99');
    expect(localStorageMock.getItem('gn360_logs_criticos')).toContain('Falha crítica');

    limparLogsOperacionais();
    expect(localStorageMock.getItem('gn360_logs_criticos')).toBeNull();
    errSpy.mockRestore();
  });
});

describe('sharedRepoHelpers - contrato multiplataforma', () => {
  it('gerencia configs extras, sessão e formatação sem electronAPI', () => {
    const { localStorageMock, sessionStorageMock } = setupWebGlobals({ withElectronApi: false });

    salvarConfigsExtrasLocal('EMP-1', { taxaDeliveryPadrao: 7.5, logoUrl: 'https://img/logo.png' });
    const cfg = carregarConfigsExtrasLocal('EMP-1');
    expect(cfg.taxaDeliveryPadrao).toBe(7.5);
    expect(cfg.logoUrl).toBe('https://img/logo.png');

    const sessao = makeSessao('SUPABASE');
    salvarSessaoLocal(sessao, false);
    expect(sessionStorageMock.getItem('gn360_session_v2')).toBeTruthy();
    expect(localStorageMock.getItem('gn360_session_v2')).toBeNull();
    expect(recuperarSessaoLocal()?.unidadeAtivaId).toBe('EMP-1');

    limparSessaoLocal();
    expect(recuperarSessaoLocal()).toBeNull();

    expect(calcularProximoNumeroSequencial(['001', '009', 'abc'])).toBe('10');
    expect(formatarCodigoPedidoPadrao('D', 'D-42 (BOT ZAP)')).toBe('D - 0042 ZAP');
    expect(normalizarNomeClienteChave('  João Ávila  ')).toBe('joao avila');
    expect(normalizarTelefoneDigitos('+55 (11) 98765-4321')).toBe('11987654321');
  });

  it('filtra unidades por perfil e faz fallback local em lerChaveConfigSaas/gravarChaveConfigSaas', async () => {
    setupWebGlobals({ withElectronApi: true });

    const empresas: Empresa[] = [
      { id: 'FIL-1', grupo_id: 'G1', nome: 'Filial 1', tipo: 'FILIAL', dono_nome: 'Dono', cnpj: '', telefone: '', cidade: '', chave_pix: '', drive_folder_id: '', planilha_espelho_id: '', plano: 'PRO', status_assinatura: 'ATIVO', valido_ate: '2099-01-01', setup_concluido: true },
      { id: 'MAT-1', grupo_id: 'G1', nome: 'Matriz', tipo: 'MATRIZ', dono_nome: 'Dono', cnpj: '', telefone: '', cidade: '', chave_pix: '', drive_folder_id: '', planilha_espelho_id: '', plano: 'PRO', status_assinatura: 'ATIVO', valido_ate: '2099-01-01', setup_concluido: true },
      { id: 'OUT-1', grupo_id: 'G2', nome: 'Outro Grupo', tipo: 'MATRIZ', dono_nome: 'Outro', cnpj: '', telefone: '', cidade: '', chave_pix: '', drive_folder_id: '', planilha_espelho_id: '', plano: 'PRO', status_assinatura: 'ATIVO', valido_ate: '2099-01-01', setup_concluido: true }
    ];
    const dono: Usuario = { id: 'U1', empresa_id: 'FIL-1', grupo_id: 'G1', username: 'dono', nome: 'Dono', email: 'dono@teste.com', perfil: 'DONO', ativo: true };
    const resumo = buildUnidadesResumo(empresas, dono);
    expect(resumo.map((u) => u.id)).toEqual(['MAT-1', 'FIL-1']);

    await gravarChaveConfigSaas(null, 'CFG_TESTE', 'gn360_cfg_teste', { ativo: true });
    const lido = await lerChaveConfigSaas(null, 'CFG_TESTE', 'gn360_cfg_teste', { ativo: false });
    expect(lido).toEqual({ ativo: true });
  });
});

describe('Serviços de plataforma (Web/Capacitor vs Electron)', () => {
  it('localFolderService e thermalPrintService degradam com segurança sem electronAPI (Web/Capacitor)', async () => {
    const { winMock } = setupWebGlobals({ withElectronApi: false });

    expect(localFolderService.suportado()).toBe(false);
    expect(await localFolderService.obterStatus()).toEqual({
      suportado: false,
      conectado: false,
      nomePasta: ''
    });
    await expect(localFolderService.conectarPasta('Empresa')).rejects.toThrow(/não suporta/i);

    expect(getStatusImpressoraBluetooth()).toEqual({ conectada: false, nome: '' });
    const btRes = await conectarImpressoraBluetooth();
    expect(btRes.ok).toBe(false);

    const serialRes = await conectarImpressoraSerialCom();
    expect(serialRes.ok).toBe(false);

    winMock.addEventListener = winMock.addEventListener as (t: string, cb: (e: Event) => void) => void;
    let capturado = false;
    (winMock.addEventListener as (t: string, cb: (e: Event) => void) => void)('gn360:print-preview', (ev) => {
      ev.preventDefault();
      capturado = true;
    });
    imprimirHtmlTermico('<div class="center">Cupom</div>', '80mm');
    expect(capturado).toBe(true);
  });

  it('funciona em ambiente Electron (com window.electronAPI mockado) e bridge Android Capacitor', async () => {
    const { winMock } = setupWebGlobals({
      withElectronApi: true,
      userAgent: 'Mozilla/5.0 Electron/45.4.1'
    });

    const writeMock = vi.fn().mockResolvedValue(undefined);
    const closeMock = vi.fn().mockResolvedValue(undefined);
    const fakePort = {
      open: vi.fn().mockResolvedValue(undefined),
      close: closeMock,
      writable: {
        locked: false,
        getWriter: () => ({ write: writeMock, releaseLock: vi.fn() })
      }
    };
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 Electron/45.4.1',
      serial: {
        requestPort: vi.fn().mockResolvedValue(fakePort),
        getPorts: vi.fn().mockResolvedValue([fakePort])
      }
    });

    const serialOk = await conectarImpressoraSerialCom();
    expect(serialOk.ok).toBe(true);
    expect(writeMock).toHaveBeenCalled();

    // Simula bridge nativo Android (Capacitor)
    winMock.AndroidThermalBridge = {
      listPairedPrinters: () =>
        JSON.stringify({ ok: true, devices: [{ name: 'Printer_AF72', address: '00:11:22:33:44:55' }] }),
      printBase64: () => JSON.stringify({ ok: true })
    };
    const androidBt = await conectarImpressoraBluetooth();
    expect(androidBt.ok).toBe(true);
    expect(getStatusImpressoraBluetooth()).toEqual({ conectada: true, nome: 'Printer_AF72' });
  });
});
