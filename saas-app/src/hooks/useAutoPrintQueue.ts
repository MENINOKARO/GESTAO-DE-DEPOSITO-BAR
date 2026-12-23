import { useEffect, useRef } from 'react';
import type { PainelSnapshot, SessaoAtiva } from '../types/domain';
import {
  getAutoPrintDeliveryEmpresa,
  imprimirCupomTermicoDelivery,
  reconectarImpressoraBluetoothSalva,
  type PrintPreviewPayload
} from '../services/thermalPrintService';
import {
  notificarNovoPedidoDelivery,
  solicitarPermissaoNotificacaoDelivery
} from '../services/deliveryNotificationService';
import { beep } from '../utils/soundFeedback';

interface UseAutoPrintQueueParams {
  sessao: SessaoAtiva | null;
  snapshot: PainelSnapshot | null;
  onPrintPreview: (payload: PrintPreviewPayload) => void;
}

export function useAutoPrintQueue({
  sessao,
  snapshot,
  onPrintPreview
}: UseAutoPrintQueueParams): void {
  const seenDeliveryIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!sessao) return;
    void reconectarImpressoraBluetoothSalva();
    void solicitarPermissaoNotificacaoDelivery();
  }, [sessao]);

  // Auto-impressão e notificação push global de novos pedidos Delivery (funciona em qualquer aba)
  useEffect(() => {
    if (!snapshot || !sessao) {
      seenDeliveryIdsRef.current = null;
      return;
    }
    const idsAtuais = new Set((snapshot.delivery || []).map((p) => p.id));
    if (seenDeliveryIdsRef.current === null) {
      seenDeliveryIdsRef.current = idsAtuais;
      return;
    }
    const novos = (snapshot.delivery || []).filter(
      (p) => !seenDeliveryIdsRef.current!.has(p.id) && p.status === 'PENDENTE'
    );
    const autoPrintAtivo = getAutoPrintDeliveryEmpresa(sessao.unidadeAtivaId);
    for (const novo of novos) {
      beep();
      void notificarNovoPedidoDelivery(novo, snapshot.empresa);
      if (autoPrintAtivo) {
        imprimirCupomTermicoDelivery(novo, snapshot.empresa);
      }
    }
    seenDeliveryIdsRef.current = idsAtuais;
  }, [snapshot, sessao]);

  // Listener global de pré-visualização de impressão térmica
  useEffect(() => {
    const handler = (ev: Event) => {
      const ce = ev as CustomEvent<PrintPreviewPayload>;
      if (ce.detail) {
        ev.preventDefault();
        onPrintPreview(ce.detail);
      }
    };
    window.addEventListener('gn360:print-preview', handler);
    return () => window.removeEventListener('gn360:print-preview', handler);
  }, [onPrintPreview]);
}
