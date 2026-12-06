import { useEffect, useRef } from 'react';
import type { SessaoAtiva } from '../types/domain';
import {
  LAST_ACTIVITY_STORAGE_KEY,
  SESSION_LOCAL_KEY,
  limparSessaoLocal,
  registrarAtividadeUsuarioLocal,
  renovarAtividadeSessaoServidor,
  revogarSessaoAtual,
  sessaoExpirouPorInatividade
} from '../services/dataRepository';

const THROTTLE_ATIVIDADE_LOCAL_MS = 15 * 1000;
const THROTTLE_RENOVACAO_SERVIDOR_MS = 3 * 60 * 1000;
const INTERVALO_CHECAGEM_INATIVIDADE_MS = 30 * 1000;

const EVENTOS_INTERACAO_HUMANA: ReadonlyArray<keyof WindowEventMap> = [
  'pointerdown',
  'keydown',
  'touchstart',
  'click',
  'input',
  'wheel',
  'scroll'
];

interface UseSessionIdleTimeoutParams {
  sessao: SessaoAtiva | null;
  onSessaoExpirada: (mensagem: string) => void;
}

export function useSessionIdleTimeout({
  sessao,
  onSessaoExpirada
}: UseSessionIdleTimeoutParams): void {
  const onSessaoExpiradaRef = useRef(onSessaoExpirada);
  onSessaoExpiradaRef.current = onSessaoExpirada;

  useEffect(() => {
    if (!sessao || typeof window === 'undefined') return;

    let cancelado = false;
    let expirando = false;
    let ultimoRegistroLocal = Date.now();
    let ultimaRenovacaoServidor = Date.now();
    let houveInteracaoDesdeRenovacao = false;

    const encerrarPorInatividade = (
      mensagem = 'Sessão encerrada após 30 minutos sem uso.',
      revogarNoServidor = true
    ) => {
      if (expirando || cancelado) return;
      expirando = true;
      if (revogarNoServidor) {
        void revogarSessaoAtual(sessao);
      }
      limparSessaoLocal();
      onSessaoExpiradaRef.current(mensagem);
    };

    const verificarExpiracao = (): boolean => {
      if (sessaoExpirouPorInatividade()) {
        encerrarPorInatividade('Sessão encerrada após 30 minutos sem uso.', true);
        return true;
      }
      return false;
    };

    const tentarRenovarServidor = (agora: number) => {
      if (!houveInteracaoDesdeRenovacao) return;
      if (agora - ultimaRenovacaoServidor < THROTTLE_RENOVACAO_SERVIDOR_MS) return;
      ultimaRenovacaoServidor = agora;
      houveInteracaoDesdeRenovacao = false;
      void renovarAtividadeSessaoServidor(sessao).then((res) => {
        if (cancelado) return;
        if (res.expirada) {
          encerrarPorInatividade('Sessão encerrada após 30 minutos sem uso.', false);
        }
      });
    };

    // Checagem imediata ao montar/retomar sessão
    if (verificarExpiracao()) return;

    const onInteracaoHumana = () => {
      if (verificarExpiracao()) return;
      const agora = Date.now();
      houveInteracaoDesdeRenovacao = true;
      if (agora - ultimoRegistroLocal >= THROTTLE_ATIVIDADE_LOCAL_MS) {
        ultimoRegistroLocal = agora;
        registrarAtividadeUsuarioLocal(agora);
      }
      tentarRenovarServidor(agora);
    };

    const onRetornoApp = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      verificarExpiracao();
    };

    const onStorageSync = (e: StorageEvent) => {
      if (e.key === SESSION_LOCAL_KEY && !e.newValue) {
        encerrarPorInatividade('Sessão encerrada em outra aba.', false);
        return;
      }
      if (e.key === LAST_ACTIVITY_STORAGE_KEY && e.newValue) {
        const ts = Number(e.newValue);
        if (Number.isFinite(ts) && ts > ultimoRegistroLocal) {
          ultimoRegistroLocal = ts;
        }
      }
    };

    for (const ev of EVENTOS_INTERACAO_HUMANA) {
      window.addEventListener(ev, onInteracaoHumana, { passive: true });
    }
    window.addEventListener('focus', onRetornoApp);
    window.addEventListener('pageshow', onRetornoApp);
    window.addEventListener('storage', onStorageSync);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onRetornoApp);
    }

    const timer = window.setInterval(() => {
      if (verificarExpiracao()) return;
      tentarRenovarServidor(Date.now());
    }, INTERVALO_CHECAGEM_INATIVIDADE_MS);

    return () => {
      cancelado = true;
      window.clearInterval(timer);
      for (const ev of EVENTOS_INTERACAO_HUMANA) {
        window.removeEventListener(ev, onInteracaoHumana);
      }
      window.removeEventListener('focus', onRetornoApp);
      window.removeEventListener('pageshow', onRetornoApp);
      window.removeEventListener('storage', onStorageSync);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onRetornoApp);
      }
    };
  }, [sessao]);
}
