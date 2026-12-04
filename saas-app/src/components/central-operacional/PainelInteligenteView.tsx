import { useState } from 'react';
import {
  History,
  Search
} from 'lucide-react';
import {
  formatarDataHoraBr
} from '../../utils/formatters';
import {
  ClienteQuickModal
} from '../ClienteQuickModal';
import { DemonstrativoFiscalCard } from '../financeiro/DemonstrativoFiscalCard';
import { DemonstrativoFiscalModal } from '../financeiro/DemonstrativoFiscalModal';
import type { CentralOperacionalState } from '../../hooks/useCentralOperacional';

export function PainelInteligenteView({ c }: { c: CentralOperacionalState }) {
  const [modalDemonstrativoAberto, setModalDemonstrativoAberto] = useState(false);
  const {
    sessao,
    snapshot,
    podeVerGestao,
    onNotify,
    onAtualizar,
    buscaPi,
    setBuscaPi,
    busy,
    modalClienteAberto,
    setModalClienteAberto,
    secoesFiltradas
  } = c;

  return (
    <>
      {/* BARRA DE BUSCA NO PAINEL INTELIGENTE */}
      <div
        className="panel-card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12
        }}
      >
        <div>
          <h3 style={{ fontSize: 17, fontWeight: 800 }}>🧠 Painel Inteligente &amp; Central 360°</h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Acesso rápido a operações, auditorias, fechamentos fiscais, relatórios e backup.
          </p>
        </div>

        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: 420 }}>
          <Search
            size={15}
            color="#94a3b8"
            style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            id="buscaPainelInteligente"
            type="text"
            className="field-input"
            style={{ paddingLeft: 34 }}
            placeholder="🔍 Buscar ação, relatório, conferência, fiscal..."
            value={buscaPi}
            onChange={(e) => setBuscaPi(e.target.value)}
          />
        </div>
      </div>

      {/* DEMONSTRATIVO FISCAL & CONTÁBIL (SOMENTE GESTÃO) */}
      {podeVerGestao && (
        <>
          <DemonstrativoFiscalCard
            snapshot={snapshot}
            onAbrirCompleto={() => setModalDemonstrativoAberto(true)}
          />
          <DemonstrativoFiscalModal
            aberto={modalDemonstrativoAberto}
            onFechar={() => setModalDemonstrativoAberto(false)}
            snapshot={snapshot}
            onNotify={onNotify}
          />
        </>
      )}

      {/* 5 SEÇÕES DO PAINEL INTELIGENTE */}
      {secoesFiltradas.length === 0 ? (
        <div className="panel-card" style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
          Nenhuma ação encontrada para "{buscaPi}".
        </div>
      ) : (
        secoesFiltradas.map((secao) => (
          <section key={secao.id} className="pi-secao">
            <div className="pi-secao-titulo">{secao.titulo}</div>
            <div className="pi-grid">
              {secao.cards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  disabled={busy}
                  className={`pi-card ${card.danger ? 'pi-card-danger' : ''}`}
                  onClick={card.onClick}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: card.danger
                        ? 'rgba(239, 68, 68, 0.16)'
                        : 'rgba(139, 92, 246, 0.14)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    {card.icone}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-main)' }}>
                      {card.titulo}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.35 }}>
                      {card.subtitulo}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))
      )}

      {/* AUDITORIA & LOGS COMPACTOS (SOMENTE GESTÃO) */}
      {podeVerGestao && (
        <div id="secaoLogsAuditoria" className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={17} color="#c4b5fd" />
              <span>Auditoria &amp; Logs do Sistema</span>
            </h3>
            <span className="badge badge-purple">Últimos 20 eventos</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data/Hora</th>
                  <th>Usuário</th>
                  <th>Ação</th>
                  <th>Canal</th>
                  <th>Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                      Nenhum log registrado até o momento.
                    </td>
                  </tr>
                ) : (
                  snapshot.logs.slice(0, 20).map((lg) => (
                    <tr key={lg.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                        {formatarDataHoraBr(lg.data_hora)}
                      </td>
                      <td style={{ fontWeight: 600 }}>{lg.usuario || '--'}</td>
                      <td>
                        <span className="badge badge-purple">{lg.acao}</span>
                      </td>
                      <td>{lg.canal}</td>
                      <td>{lg.detalhes}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ClienteQuickModal
        sessao={sessao}
        aberto={modalClienteAberto}
        onFechar={() => setModalClienteAberto(false)}
        onNotify={onNotify}
        onCriado={async () => {
          await onAtualizar();
        }}
      />
    </>
  );
}
