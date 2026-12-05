import type {
  Comanda,
  DeliveryPedido,
  FormaPagamento,
  ItemCarrinho,
  PainelSnapshot,
  SessaoAtiva
} from '../types/domain';
import { registrarErroOperacional } from './loggerService';

const SNAPSHOT_CACHE_PREFIX = 'gn360_snapshot_cache_';
const OUTBOX_PREFIX = 'gn360_offline_outbox_';

export type TipoOperacaoOffline =
  | 'REGISTRAR_VENDA_PDV'
  | 'ABRIR_COMANDA'
  | 'CRIAR_PEDIDO_DELIVERY';

export interface OperacaoOfflinePdvPayload {
  itens: ItemCarrinho[];
  formaPagamento: FormaPagamento;
  clienteNome: string;
  permitirEstoqueNegativo: boolean;
  descontoPct: number;
}

export interface OperacaoOfflineComandaPayload {
  clienteNome: string;
  itens: ItemCarrinho[];
  permitirEstoqueNegativo: boolean;
}

export interface OperacaoOfflineDeliveryPayload {
  dados: {
    cliente: string;
    telefone: string;
    endereco: string;
    taxaEntrega: number;
    formaPagamento: FormaPagamento;
    entregador: string;
    observacoes: string;
    itens: ItemCarrinho[];
    descontoPct?: number;
  };
  permitirEstoqueNegativo: boolean;
}

export interface OperacaoOfflineItem {
  id: string;
  empresaId: string;
  tipo: TipoOperacaoOffline;
  criadoEm: string;
  tentativas: number;
  ultimoErro?: string;
  payload:
    | OperacaoOfflinePdvPayload
    | OperacaoOfflineComandaPayload
    | OperacaoOfflineDeliveryPayload;
}

let syncEmAndamento = false;

export function isNavegadorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function isErroRedeOffline(err: unknown): boolean {
  if (!isNavegadorOnline()) return true;
  const msg = String(err instanceof Error ? err.message : err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('fetch')
  );
}

export function salvarSnapshotOfflineCache(empresaId: string, snapshot: PainelSnapshot): void {
  try {
    localStorage.setItem(`${SNAPSHOT_CACHE_PREFIX}${empresaId}`, JSON.stringify(snapshot));
  } catch (err) {
    registrarErroOperacional('offlineSyncService.salvarSnapshotOfflineCache', err, { empresaId }, 'aviso');
  }
}

export function lerSnapshotOfflineCache(empresaId: string): PainelSnapshot | null {
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_CACHE_PREFIX}${empresaId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PainelSnapshot;
  } catch (err) {
    registrarErroOperacional('offlineSyncService.lerSnapshotOfflineCache', err, { empresaId }, 'aviso');
    return null;
  }
}

export function listarOperacoesOffline(empresaId: string): OperacaoOfflineItem[] {
  try {
    const raw = localStorage.getItem(`${OUTBOX_PREFIX}${empresaId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OperacaoOfflineItem[]) : [];
  } catch (err) {
    registrarErroOperacional('offlineSyncService.listarOperacoesOffline', err, { empresaId }, 'aviso');
    return [];
  }
}

export function contarOperacoesOffline(empresaId: string): number {
  return listarOperacoesOffline(empresaId).length;
}

function salvarOperacoesOffline(empresaId: string, itens: OperacaoOfflineItem[]): void {
  try {
    if (itens.length === 0) {
      localStorage.removeItem(`${OUTBOX_PREFIX}${empresaId}`);
    } else {
      localStorage.setItem(`${OUTBOX_PREFIX}${empresaId}`, JSON.stringify(itens));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gn360:offline-outbox-changed', { detail: { empresaId, count: itens.length } }));
    }
  } catch (err) {
    registrarErroOperacional('offlineSyncService.salvarOperacoesOffline', err, { empresaId }, 'aviso');
  }
}

function abaterEstoqueNoSnapshotCache(snap: PainelSnapshot, itens: ItemCarrinho[]): void {
  const mapaQtd = new Map<string, number>();
  for (const it of itens) {
    mapaQtd.set(it.produto.id, (mapaQtd.get(it.produto.id) || 0) + it.quantidade);
  }
  snap.produtos = snap.produtos.map((p) => {
    const delta = mapaQtd.get(p.id) || 0;
    if (!delta) return p;
    return { ...p, estoque_atual: Number(p.estoque_atual || 0) - delta };
  });
}

export function enfileirarOperacaoOffline(
  empresaId: string,
  tipo: TipoOperacaoOffline,
  payload: OperacaoOfflineItem['payload']
): OperacaoOfflineItem {
  const atual = listarOperacoesOffline(empresaId);
  const novoItem: OperacaoOfflineItem = {
    id: `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    empresaId,
    tipo,
    criadoEm: new Date().toISOString(),
    tentativas: 0,
    payload
  };
  salvarOperacoesOffline(empresaId, [...atual, novoItem]);

  // Reflete imediatamente no cache local de snapshot para continuidade operacional
  const snap = lerSnapshotOfflineCache(empresaId);
  if (snap) {
    if (tipo === 'REGISTRAR_VENDA_PDV') {
      const p = payload as OperacaoOfflinePdvPayload;
      abaterEstoqueNoSnapshotCache(snap, p.itens);
      const total = p.itens.reduce((acc, it) => acc + it.quantidade * it.produto.preco_venda, 0);
      snap.kpis.faturamentoDia = Number((snap.kpis.faturamentoDia + total).toFixed(2));
      snap.kpis.faturamentoMes = Number((snap.kpis.faturamentoMes + total).toFixed(2));
      snap.kpis.vendasHojeCount += 1;
    } else if (tipo === 'ABRIR_COMANDA') {
      const p = payload as OperacaoOfflineComandaPayload;
      abaterEstoqueNoSnapshotCache(snap, p.itens);
      const total = p.itens.reduce((acc, it) => acc + it.quantidade * it.produto.preco_venda, 0);
      const novaComanda: Comanda = {
        id: novoItem.id,
        empresa_id: empresaId,
        pedido: `OFF-${novoItem.id.slice(-4)}`,
        cliente: p.clienteNome || 'Balcão',
        status: 'ABERTA',
        data_abertura: novoItem.criadoEm,
        total,
        pago: 0,
        saldo: total,
        operador: 'Offline',
        itens: p.itens.map((it, idx) => ({
          id: `${novoItem.id}-${idx}`,
          produto_id: it.produto.id,
          produto_nome: it.produto.nome,
          quantidade: it.quantidade,
          preco_unitario: it.produto.preco_venda,
          subtotal: it.quantidade * it.produto.preco_venda,
          hora: novoItem.criadoEm
        }))
      };
      snap.comandas = [novaComanda, ...snap.comandas];
    } else if (tipo === 'CRIAR_PEDIDO_DELIVERY') {
      const p = payload as OperacaoOfflineDeliveryPayload;
      abaterEstoqueNoSnapshotCache(snap, p.dados.itens);
      const valorProd = p.dados.itens.reduce((acc, it) => acc + it.quantidade * it.produto.preco_venda, 0);
      const novoDel: DeliveryPedido = {
        id: novoItem.id,
        empresa_id: empresaId,
        pedido: `OFF-${novoItem.id.slice(-4)}`,
        cliente: p.dados.cliente,
        telefone: p.dados.telefone,
        endereco: p.dados.endereco,
        status: 'PENDENTE',
        valor_produtos: valorProd,
        taxa_entrega: p.dados.taxaEntrega,
        total: valorProd + p.dados.taxaEntrega,
        forma_pagamento: p.dados.formaPagamento,
        entregador: p.dados.entregador,
        observacoes: p.dados.observacoes,
        data_hora: novoItem.criadoEm,
        itens: p.dados.itens.map((it, idx) => ({
          id: `${novoItem.id}-${idx}`,
          produto_id: it.produto.id,
          produto_nome: it.produto.nome,
          quantidade: it.quantidade,
          preco_unitario: it.produto.preco_venda,
          subtotal: it.quantidade * it.produto.preco_venda,
          hora: novoItem.criadoEm
        }))
      };
      snap.delivery = [novoDel, ...snap.delivery];
    }
    salvarSnapshotOfflineCache(empresaId, snap);
  }

  return novoItem;
}

export async function sincronizarFilaOffline(
  sessao: SessaoAtiva,
  executor: (item: OperacaoOfflineItem) => Promise<{ ok: boolean; msg?: string }>
): Promise<{ sincronizados: number; pendentes: number }> {
  const empId = sessao.unidadeAtivaId;
  const filaInicial = listarOperacoesOffline(empId);
  if (filaInicial.length === 0 || !isNavegadorOnline() || syncEmAndamento) {
    return { sincronizados: 0, pendentes: filaInicial.length };
  }

  syncEmAndamento = true;
  let sincronizados = 0;
  const restantes: OperacaoOfflineItem[] = [];

  try {
    for (let i = 0; i < filaInicial.length; i++) {
      const item = filaInicial[i];
      if (!isNavegadorOnline()) {
        restantes.push(...filaInicial.slice(i));
        break;
      }
      try {
        const res = await executor(item);
        if (res.ok) {
          sincronizados += 1;
        } else {
          restantes.push({
            ...item,
            tentativas: item.tentativas + 1,
            ultimoErro: res.msg || 'Falha ao sincronizar'
          });
        }
      } catch (err) {
        restantes.push({
          ...item,
          tentativas: item.tentativas + 1,
          ultimoErro: err instanceof Error ? err.message : String(err)
        });
        if (isErroRedeOffline(err)) {
          restantes.push(...filaInicial.slice(i + 1));
          break;
        }
      }
    }
    salvarOperacoesOffline(empId, restantes);
    return { sincronizados, pendentes: restantes.length };
  } finally {
    syncEmAndamento = false;
  }
}
