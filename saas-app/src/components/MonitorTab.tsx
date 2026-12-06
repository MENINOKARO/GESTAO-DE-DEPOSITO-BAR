import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bike, CheckCircle2, Maximize2, Minimize2, Monitor, UtensilsCrossed, Volume2 } from 'lucide-react';
import type { Comanda, DeliveryPedido, SessaoAtiva } from '../types/domain';
import { notificarEquipePedidoProntoKds } from '../services/dataRepository';
import { beep } from '../utils/soundFeedback';

interface MonitorTabProps {
  sessao: SessaoAtiva;
  comandas: Comanda[];
  deliverys: DeliveryPedido[];
  onNotify: (texto: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
  onVoltarSistema?: () => void;
}

interface CartaoKds {
  chave: string;
  tipo: 'COMANDA' | 'DELIVERY';
  codigo: string;
  cliente: string;
  dataIso: string;
  statusLabel: string;
  detalhe: string;
  itens: Array<{ nome: string; qtd: number }>;
}

export function MonitorTab({ sessao, comandas, deliverys, onNotify, onVoltarSistema }: MonitorTabProps) {
  const [filtro, setFiltro] = useState<'TODOS' | 'COMANDA' | 'DELIVERY'>('TODOS');
  const [somAtivo, setSomAtivo] = useState(true);
  const [telaCheia, setTelaCheia] = useState(false);
  const [prontos, setProntos] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(`gn360_kds_prontos_${sessao.unidadeAtivaId}`);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const seenKeysRef = useRef<Set<string> | null>(null);

  const cartoes = useMemo<CartaoKds[]>(() => {
    const lista: CartaoKds[] = [];

    for (const c of comandas) {
      if (c.status !== 'ABERTA' || !c.itens || c.itens.length === 0) continue;
      lista.push({
        chave: `CMD-${c.id}`,
        tipo: 'COMANDA',
        codigo: c.pedido || c.id.slice(-4),
        cliente: c.mesa ? `🪑 ${c.mesa} — ${c.cliente || 'Cliente'}` : c.cliente || 'Balcão / Mesa',
        dataIso: c.data_abertura,
        statusLabel: 'COMANDA ABERTA',
        detalhe: c.operador ? `Atendente: ${c.operador}` : 'Direcionar p/ Balcão / Mesa',
        itens: c.itens.map((it) => ({ nome: it.produto_nome, qtd: it.quantidade }))
      });
    }

    for (const d of deliverys) {
      if (d.status !== 'PENDENTE' && d.status !== 'PREPARANDO') continue;
      lista.push({
        chave: `DEL-${d.id}`,
        tipo: 'DELIVERY',
        codigo: d.pedido || d.id.slice(-4),
        cliente: d.cliente || 'Cliente Delivery',
        dataIso: d.data_hora,
        statusLabel: d.status === 'PREPARANDO' ? 'EM PREPARO' : 'NOVO DELIVERY',
        detalhe: d.endereco ? `Entrega: ${d.endereco}` : 'Direcionar p/ Expedição Delivery',
        itens: (d.itens || []).map((it) => ({ nome: it.produto_nome, qtd: it.quantidade }))
      });
    }

    return lista.sort((a, b) => new Date(a.dataIso).getTime() - new Date(b.dataIso).getTime());
  }, [comandas, deliverys]);

  useEffect(() => {
    const chavesAtuais = new Set(cartoes.map((c) => c.chave));
    if (seenKeysRef.current === null) {
      seenKeysRef.current = chavesAtuais;
      return;
    }
    const temNovo = cartoes.some((c) => !seenKeysRef.current!.has(c.chave) && !prontos[c.chave]);
    if (temNovo && somAtivo) {
      beep();
    }
    seenKeysRef.current = chavesAtuais;
  }, [cartoes, prontos, somAtivo]);

  const visiveis = cartoes.filter((c) => {
    if (prontos[c.chave]) return false;
    if (filtro === 'TODOS') return true;
    return c.tipo === filtro;
  });

  function alternarTelaCheia() {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().then(() => setTelaCheia(true)).catch(() => {});
    } else {
      void document.exitFullscreen().then(() => setTelaCheia(false)).catch(() => {});
    }
  }

  function marcarPronto(cartao: CartaoKds) {
    const next = { ...prontos, [cartao.chave]: true };
    setProntos(next);
    try {
      localStorage.setItem(`gn360_kds_prontos_${sessao.unidadeAtivaId}`, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (somAtivo) beep();
    void notificarEquipePedidoProntoKds(sessao, cartao.tipo, cartao.codigo, cartao.cliente);
    onNotify(
      `${cartao.tipo === 'COMANDA' ? '🍺 Comanda' : '🛵 Delivery'} #${cartao.codigo} marcado como PRONTO para retirada/entrega!`,
      'success'
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="panel-card"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}
      >
        <div>
          <h3 style={{ fontSize: 18, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Monitor size={20} color="#38bdf8" /> Monitor de Preparo (KDS)
          </h3>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
            Fila unificada em tempo real para equipe de preparação — Comandas e Delivery separados por destino.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {onVoltarSistema && (
            <button type="button" className="btn btn-xs" onClick={onVoltarSistema}>
              <ArrowLeft size={13} /> Voltar ao Sistema
            </button>
          )}
          <button
            type="button"
            className={`btn btn-xs ${filtro === 'TODOS' ? 'btn-primary' : ''}`}
            onClick={() => setFiltro('TODOS')}
          >
            Todos ({cartoes.filter((c) => !prontos[c.chave]).length})
          </button>
          <button
            type="button"
            className={`btn btn-xs ${filtro === 'COMANDA' ? 'btn-primary' : ''}`}
            onClick={() => setFiltro('COMANDA')}
          >
            🍺 Comandas ({cartoes.filter((c) => !prontos[c.chave] && c.tipo === 'COMANDA').length})
          </button>
          <button
            type="button"
            className={`btn btn-xs ${filtro === 'DELIVERY' ? 'btn-primary' : ''}`}
            onClick={() => setFiltro('DELIVERY')}
          >
            🛵 Delivery ({cartoes.filter((c) => !prontos[c.chave] && c.tipo === 'DELIVERY').length})
          </button>
          <button
            type="button"
            className={`btn btn-xs ${somAtivo ? 'btn-success' : ''}`}
            onClick={() => setSomAtivo((v) => !v)}
            title="Ativar/desativar alerta sonoro de novos pedidos"
          >
            <Volume2 size={13} /> {somAtivo ? 'Som ON' : 'Som OFF'}
          </button>
          <button type="button" className="btn btn-xs" onClick={alternarTelaCheia}>
            {telaCheia ? <Minimize2 size={13} /> : <Maximize2 size={13} />} {telaCheia ? 'Sair Tela Cheia' : 'Tela Cheia'}
          </button>
        </div>
      </div>

      {visiveis.length === 0 ? (
        <div className="panel-card" style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
          <CheckCircle2 size={38} color="#34d399" style={{ marginBottom: 10 }} />
          <div style={{ fontSize: 16, fontWeight: 700, color: '#e2e8f0' }}>Nenhum pedido aguardando preparo!</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>
            Assim que uma Comanda for aberta ou um Delivery entrar, aparecerá aqui automaticamente.
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
          {visiveis.map((c) => {
            const ehDelivery = c.tipo === 'DELIVERY';
            const corBorda = ehDelivery ? 'rgba(56, 189, 248, 0.55)' : 'rgba(245, 158, 11, 0.55)';
            const bgBadge = ehDelivery ? 'rgba(14, 165, 233, 0.22)' : 'rgba(245, 158, 11, 0.22)';
            const corTexto = ehDelivery ? '#38bdf8' : '#fbbf24';

            return (
              <div
                key={c.chave}
                className="panel-card"
                style={{
                  border: `2px solid ${corBorda}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 12
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 10px',
                        borderRadius: 999,
                        fontWeight: 800,
                        fontSize: 12,
                        background: bgBadge,
                        color: corTexto
                      }}
                    >
                      {ehDelivery ? <Bike size={14} /> : <UtensilsCrossed size={14} />}
                      {ehDelivery ? 'DELIVERY' : 'COMANDA'} #{c.codigo}
                    </span>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: corTexto }}>
                      {c.statusLabel}
                    </span>
                  </div>

                  <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 2 }}>{c.cliente}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>{c.detalhe}</div>

                  <div
                    style={{
                      borderTop: '1px dashed rgba(148,163,184,0.28)',
                      paddingTop: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6
                    }}
                  >
                    {c.itens.map((it, idx) => (
                      <div key={idx} style={{ fontSize: 15, fontWeight: 700, display: 'flex', gap: 8 }}>
                        <span style={{ color: corTexto }}>{it.qtd}x</span>
                        <span>{it.nome}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <button type="button" className="btn btn-success" onClick={() => marcarPronto(c)}>
                  <CheckCircle2 size={16} /> Marcar Pronto ({ehDelivery ? 'Expedição' : 'Balcão'})
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
