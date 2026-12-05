import type { SessaoAtiva } from '../types/domain';
import {
  sincronizarFilaOffline,
  type OperacaoOfflineComandaPayload,
  type OperacaoOfflineDeliveryPayload,
  type OperacaoOfflinePdvPayload
} from './offlineSyncService';
import { abrirComandaComItens, registrarVendaPdv } from './repositories/pdvComandasRepo';
import { criarPedidoDelivery } from './repositories/deliveryRepo';

/**
 * Executa a sincronização FIFO das operações pendentes na fila offline para a nuvem.
 */
export async function sincronizarPendenciasOffline(
  sessao: SessaoAtiva
): Promise<{ sincronizados: number; pendentes: number }> {
  if (sessao.modoBanco !== 'SUPABASE') {
    return { sincronizados: 0, pendentes: 0 };
  }

  return sincronizarFilaOffline(sessao, async (item) => {
    if (item.tipo === 'REGISTRAR_VENDA_PDV') {
      const p = item.payload as OperacaoOfflinePdvPayload;
      return registrarVendaPdv(
        sessao,
        p.itens,
        p.formaPagamento,
        p.clienteNome,
        p.permitirEstoqueNegativo,
        p.descontoPct
      );
    }
    if (item.tipo === 'ABRIR_COMANDA') {
      const p = item.payload as OperacaoOfflineComandaPayload;
      return abrirComandaComItens(
        sessao,
        p.clienteNome,
        p.itens,
        p.permitirEstoqueNegativo
      );
    }
    if (item.tipo === 'CRIAR_PEDIDO_DELIVERY') {
      const p = item.payload as OperacaoOfflineDeliveryPayload;
      return criarPedidoDelivery(sessao, p.dados, p.permitirEstoqueNegativo);
    }
    return { ok: true };
  });
}
