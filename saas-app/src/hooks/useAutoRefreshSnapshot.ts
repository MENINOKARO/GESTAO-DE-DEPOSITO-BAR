import { useEffect } from 'react';
import type { PainelSnapshot, SessaoAtiva } from '../types/domain';
import { getSupabaseClient } from '../services/supabaseClient';
import {
  obterConfigMasterSaasPublica,
  sessaoExpirouPorInatividade,
  sincronizarPendenciasOffline
} from '../services/dataRepository';
import { contarOperacoesOffline, isNavegadorOnline } from '../services/offlineSyncService';
import { localFolderService, salvarArquivoNaPastaLocal } from '../services/localFolderService';
import { acordarEvolutionServer } from '../services/whatsappEvolutionService';
import { registrarErroOperacional } from '../services/loggerService';
import { obterSubpastaMesAtual } from '../utils/formatters';

interface UseAutoRefreshSnapshotParams {
  sessao: SessaoAtiva | null;
  snapshot: PainelSnapshot | null;
  carregarDados: (sessaoAlvo: SessaoAtiva, silencioso?: boolean) => Promise<void>;
  atualizarFatiaSnapshot: (
    sessaoAlvo: SessaoAtiva,
    fatia: 'comandas' | 'delivery' | 'produtos' | 'clientes'
  ) => Promise<void>;
}

export function useAutoRefreshSnapshot({
  sessao,
  snapshot,
  carregarDados,
  atualizarFatiaSnapshot
}: UseAutoRefreshSnapshotParams): void {
  // Backup automático diário quando backupAuto está ativo
  useEffect(() => {
    if (!snapshot || !sessao || !snapshot.configsExtras.backupAuto) return;
    const empId = sessao.unidadeAtivaId;
    const hojeYmd = new Date().toISOString().slice(0, 10);
    const keyUlt = `gn360_ultimo_backup_auto_${empId}`;
    const ult = localStorage.getItem(keyUlt) || '';
    if (ult.slice(0, 10) === hojeYmd) return;

    void (async () => {
      try {
        const pastaSt = await localFolderService.obterStatus();
        if (!pastaSt.conectado) return;
        const json = JSON.stringify(snapshot, null, 2);
        const nomeArq = `Backup_Auto_${snapshot.empresa.nome.replace(/\s+/g, '_')}_${hojeYmd}.json`;
        const res = await salvarArquivoNaPastaLocal(
          snapshot.empresa.nome,
          'Backup',
          obterSubpastaMesAtual(),
          nomeArq,
          json
        );
        if (res.ok) {
          localStorage.setItem(keyUlt, new Date().toISOString());
        }
      } catch (err) {
        registrarErroOperacional('useAutoRefreshSnapshot.backupAutomaticoLocal', err, { empresaId: snapshot.empresa.id }, 'aviso');
      }
    })();
  }, [snapshot, sessao]);

  // Keep-alive Evolution API: evita hibernação do servidor enquanto o painel está aberto
  useEffect(() => {
    if (!sessao) return;
    let cancelado = false;
    const empId = sessao.unidadeAtivaId;
    let masterCache: { url: string; key: string } | null = null;

    const ping = async () => {
      try {
        let evoUrl = (localStorage.getItem(`gn360_evo_url_${empId}`) || '').trim();
        let evoKey = (localStorage.getItem(`gn360_evo_key_${empId}`) || '').trim();
        if (!evoUrl) {
          if (!masterCache) {
            const master = await obterConfigMasterSaasPublica(sessao);
            masterCache = {
              url: String(master.evolution_api_url || '').trim(),
              key: String(master.evolution_api_key || '').trim()
            };
          }
          if (cancelado) return;
          evoUrl = masterCache.url;
          if (!evoKey) evoKey = masterCache.key;
          if (evoUrl) {
            try {
              localStorage.setItem(`gn360_evo_url_${empId}`, evoUrl);
              if (evoKey) localStorage.setItem(`gn360_evo_key_${empId}`, evoKey);
            } catch (err) {
              registrarErroOperacional('useAutoRefreshSnapshot.keepAliveStorage', err, { empresaId: empId }, 'aviso');
            }
          }
        }
        if (evoUrl && !cancelado) {
          await acordarEvolutionServer(evoUrl, evoKey);
        }
      } catch (err) {
        registrarErroOperacional('useAutoRefreshSnapshot.keepAliveEvolution', err, { empresaId: empId }, 'aviso');
      }
    };
    void ping();
    const timer = window.setInterval(() => {
      void ping();
    }, 10 * 60 * 1000);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
  }, [sessao]);

  // Sincronização em tempo real entre painéis abertos (Supabase Realtime + Foco com cooldown + Fallback econômico)
  useEffect(() => {
    if (!sessao) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const tabelaPendenteRef = { valor: '' };
    const ultimaAtualizacaoRef = { valor: Date.now() };
    const realtimeConectadoRef = { valor: false };

    const agendarRefreshSilencioso = (tabela = '') => {
      if (sessaoExpirouPorInatividade()) return;
      if (tabela) {
        tabelaPendenteRef.valor = tabelaPendenteRef.valor && tabelaPendenteRef.valor !== tabela ? 'ALL' : tabela;
      } else {
        tabelaPendenteRef.valor = 'ALL';
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (sessaoExpirouPorInatividade()) return;
        const alvo = tabelaPendenteRef.valor;
        tabelaPendenteRef.valor = '';
        ultimaAtualizacaoRef.valor = Date.now();
        if (alvo === 'comandas' || alvo === 'comanda_itens') {
          void atualizarFatiaSnapshot(sessao, 'comandas');
        } else if (alvo === 'delivery' || alvo === 'delivery_itens') {
          void atualizarFatiaSnapshot(sessao, 'delivery');
        } else if (alvo === 'produtos') {
          void atualizarFatiaSnapshot(sessao, 'produtos');
        } else if (alvo === 'clientes') {
          void atualizarFatiaSnapshot(sessao, 'clientes');
        } else {
          void carregarDados(sessao, true);
        }
      }, 300);
    };

    const client = sessao.modoBanco === 'SUPABASE' ? getSupabaseClient() : null;
    const channel = client
      ? client
          .channel(`gn360-live-${sessao.unidadeAtivaId}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', filter: `empresa_id=eq.${sessao.unidadeAtivaId}` },
            (payload) => agendarRefreshSilencioso(String(payload?.table || ''))
          )
          .subscribe((status) => {
            realtimeConectadoRef.valor = status === 'SUBSCRIBED';
          })
      : null;

    const onFocusOrVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        !sessaoExpirouPorInatividade() &&
        Date.now() - ultimaAtualizacaoRef.valor >= 30_000
      ) {
        agendarRefreshSilencioso();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const tentarSincronizarOutbox = async () => {
      if (!isNavegadorOnline() || contarOperacoesOffline(sessao.unidadeAtivaId) === 0) return;
      try {
        const res = await sincronizarPendenciasOffline(sessao);
        if (res.sincronizados > 0) {
          ultimaAtualizacaoRef.valor = Date.now();
          await carregarDados(sessao, true);
        }
      } catch (err) {
        registrarErroOperacional('useAutoRefreshSnapshot.sincronizarOutbox', err, { empresaId: sessao.unidadeAtivaId }, 'aviso');
      }
    };

    const onOnline = () => {
      void tentarSincronizarOutbox();
    };
    window.addEventListener('online', onOnline);

    // Outbox offline a cada 15s (zero queries se vazia); fallback de snapshot só se Realtime cair (60s) ou a cada 3 min
    const fallbackInterval = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || sessaoExpirouPorInatividade()) return;
      void tentarSincronizarOutbox();
      const intervaloSnapshotMs = realtimeConectadoRef.valor ? 180_000 : 60_000;
      if (Date.now() - ultimaAtualizacaoRef.valor >= intervaloSnapshotMs) {
        ultimaAtualizacaoRef.valor = Date.now();
        void carregarDados(sessao, true);
      }
    }, 15_000);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('focus', onFocusOrVisible);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(fallbackInterval);
      if (client && channel) {
        void client.removeChannel(channel);
      }
    };
  }, [sessao, carregarDados, atualizarFatiaSnapshot]);

  // Auto-Refresh completo conforme configurado na aba CONFIG
  useEffect(() => {
    if (!sessao || !snapshot?.configsExtras.autoRefresh) return;
    const min = Math.max(1, Number(snapshot.configsExtras.intervaloRefreshMin) || 5);
    const id = window.setInterval(() => {
      if (sessaoExpirouPorInatividade()) return;
      void carregarDados(sessao, true);
    }, min * 60000);
    return () => window.clearInterval(id);
  }, [sessao, snapshot?.configsExtras.autoRefresh, snapshot?.configsExtras.intervaloRefreshMin, carregarDados]);
}
