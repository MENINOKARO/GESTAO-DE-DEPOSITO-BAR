import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PainelSnapshot, SessaoAtiva } from '../../types/domain';
import {
  contarOperacoesOffline,
  enfileirarOperacaoOffline,
  isErroRedeOffline,
  lerSnapshotOfflineCache,
  listarOperacoesOffline,
  salvarSnapshotOfflineCache,
  sincronizarFilaOffline
} from '../offlineSyncService';

function criarMockStorage(): Storage {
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

const sessaoMock: SessaoAtiva = {
  token: 'tok-1',
  unidadeAtivaId: 'EMP-OFF',
  modoBanco: 'SUPABASE',
  unidades: [],
  empresa: {
    id: 'EMP-OFF',
    grupo_id: 'GRP-1',
    tipo: 'MATRIZ',
    nome: 'Depósito Offline',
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
    empresa_id: 'EMP-OFF',
    grupo_id: 'GRP-1',
    username: 'admin',
    nome: 'Admin',
    email: '',
    perfil: 'DONO',
    ativo: true
  }
};

function criarSnapshotMock(): PainelSnapshot {
  return {
    empresa: sessaoMock.empresa,
    configsExtras: {
      permitirEstoqueNegativo: false,
      driveUrl: '',
      spreadsheetUrl: '',
      webappUrl: '',
      autoRefresh: true,
      intervaloRefreshMin: 5,
      backupAuto: false
    },
    kpis: {
      faturamentoDia: 0,
      faturamentoMes: 0,
      vendasHojeCount: 0,
      saldoCaixa: 0,
      valorEstoqueVenda: 100,
      valorEstoqueCusto: 60,
      produtosBaixoEstoque: 0,
      obrigacoesPendentesCount: 0,
      totalPagarPendente: 0,
      totalReceberPendente: 0
    },
    produtos: [
      {
        id: 'PROD-1',
        empresa_id: 'EMP-OFF',
        nome: 'Água 500ml',
        categoria: 'Águas',
        marca: 'Crystal',
        volume: '500ml',
        preco_venda: 3,
        estoque_minimo: 5,
        custo_medio: 1.5,
        margem_pct: 50,
        preco_sugerido: 3,
        estoque_atual: 10,
        ativo: true
      }
    ],
    vendas: [],
    comandas: [],
    delivery: [],
    caixa: [],
    contasPagar: [],
    contasReceber: [],
    clientes: [],
    usuarios: [],
    logs: []
  };
}

describe('offlineSyncService', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', criarMockStorage());
    vi.stubGlobal('navigator', { onLine: true });
  });

  it('salva e recupera snapshot em cache e atualiza estoque ao enfileirar venda offline', () => {
    const snap = criarSnapshotMock();
    salvarSnapshotOfflineCache('EMP-OFF', snap);

    enfileirarOperacaoOffline('EMP-OFF', 'REGISTRAR_VENDA_PDV', {
      itens: [{ produto: snap.produtos[0], quantidade: 2 }],
      formaPagamento: 'Dinheiro',
      clienteNome: 'Consumidor',
      permitirEstoqueNegativo: false,
      descontoPct: 0
    });

    expect(contarOperacoesOffline('EMP-OFF')).toBe(1);
    const cacheAtualizado = lerSnapshotOfflineCache('EMP-OFF');
    expect(cacheAtualizado?.produtos[0].estoque_atual).toBe(8);
    expect(cacheAtualizado?.kpis.faturamentoDia).toBe(6);
    expect(cacheAtualizado?.kpis.vendasHojeCount).toBe(1);
  });

  it('sincroniza fila em FIFO e preserva itens que falharem por erro de rede', async () => {
    const snap = criarSnapshotMock();
    enfileirarOperacaoOffline('EMP-OFF', 'REGISTRAR_VENDA_PDV', {
      itens: [{ produto: snap.produtos[0], quantidade: 1 }],
      formaPagamento: 'PIX',
      clienteNome: 'A',
      permitirEstoqueNegativo: false,
      descontoPct: 0
    });
    enfileirarOperacaoOffline('EMP-OFF', 'ABRIR_COMANDA', {
      clienteNome: 'Mesa 1',
      itens: [{ produto: snap.produtos[0], quantidade: 1 }],
      permitirEstoqueNegativo: false
    });

    let chamada = 0;
    const res = await sincronizarFilaOffline(sessaoMock, async () => {
      chamada += 1;
      if (chamada === 1) return { ok: true };
      throw new Error('Failed to fetch');
    });

    expect(res.sincronizados).toBe(1);
    expect(res.pendentes).toBe(1);
    expect(listarOperacoesOffline('EMP-OFF')[0].tipo).toBe('ABRIR_COMANDA');
  });

  it('identifica corretamente erros de rede offline', () => {
    expect(isErroRedeOffline(new Error('Failed to fetch'))).toBe(true);
    expect(isErroRedeOffline('NetworkError when attempting to fetch resource.')).toBe(true);
    expect(isErroRedeOffline('Limite de fiado excedido')).toBe(false);
  });
});
