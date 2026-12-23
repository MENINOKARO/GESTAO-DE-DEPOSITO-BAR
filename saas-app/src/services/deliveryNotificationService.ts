import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { DeliveryPedido, Empresa } from '../types/domain';
import { formatarMoeda } from '../utils/formatters';
import { registrarErroOperacional } from './loggerService';

let canalAndroidCriado = false;

async function garantirCanalAndroid(): Promise<void> {
  if (canalAndroidCriado || Capacitor.getPlatform() !== 'android') return;
  try {
    await LocalNotifications.createChannel({
      id: 'delivery_pedidos',
      name: 'Pedidos Delivery',
      description: 'Alertas de novos pedidos de Delivery recebidos',
      importance: 5,
      visibility: 1,
      vibration: true
    });
    canalAndroidCriado = true;
  } catch (err) {
    registrarErroOperacional('deliveryNotification.garantirCanalAndroid', err, undefined, 'aviso');
  }
}

export async function solicitarPermissaoNotificacaoDelivery(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      const status = await LocalNotifications.checkPermissions();
      if (status.display !== 'granted') {
        await LocalNotifications.requestPermissions();
      }
      await garantirCanalAndroid();
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch((err) => {
        console.warn('[deliveryNotification] permissão web:', err);
      });
    }
  } catch (err) {
    registrarErroOperacional('deliveryNotification.solicitarPermissao', err, undefined, 'aviso');
  }
}

export async function notificarNovoPedidoDelivery(
  pedido: DeliveryPedido,
  empresa: Pick<Empresa, 'id' | 'nome'>
): Promise<void> {
  const titulo = `🛵 Novo Pedido Delivery #${pedido.pedido || pedido.id}`;
  const corpo = `${pedido.cliente || 'Cliente'} • ${formatarMoeda(pedido.total)}${
    pedido.endereco ? ` • ${pedido.endereco}` : ''
  }`;

  try {
    if (Capacitor.isNativePlatform()) {
      const status = await LocalNotifications.checkPermissions();
      if (status.display !== 'granted') return;
      await garantirCanalAndroid();
      const notifId = Math.abs(Date.now() % 2147483000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title: titulo,
            body: corpo,
            channelId: 'delivery_pedidos',
            smallIcon: 'ic_launcher',
            extra: { pedidoId: pedido.id, empresaId: empresa.id }
          }
        ]
      });
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(titulo, {
        body: corpo,
        tag: `delivery-${pedido.id}`
      });
    }
  } catch (err) {
    registrarErroOperacional('deliveryNotification.notificarNovoPedidoDelivery', err, { pedidoId: pedido.id }, 'aviso');
  }
}
