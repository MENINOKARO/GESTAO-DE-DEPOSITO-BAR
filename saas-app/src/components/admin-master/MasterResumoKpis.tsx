import {
  Building2,
  Crown,
  MessageCircle,
  Receipt,
  RefreshCw,
  Server,
  Shield,
  Users
} from 'lucide-react';
import {
  formatarMoeda
} from '../../utils/formatters';
import type { AdminMasterState } from '../../hooks/useAdminMaster';

export function MasterResumoKpis({
  m,
  onAbrirConviteZap
}: {
  m: AdminMasterState;
  onAbrirConviteZap?: () => void;
}) {
  const {
    sessao,
    subAba,
    setSubAba,
    loading,
    busy,
    dados,
    carregar,
    kpis
  } = m;

  return (
    <>
      <div className="panel-card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 19, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Crown size={20} color="#fbbf24" />
            <span>Master SaaS — Licenças, Usuários &amp; Receita</span>
          </h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Painel exclusivo do Administrador da plataforma ({sessao.usuario.username})
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {onAbrirConviteZap && (
            <button type="button" className="btn btn-success" onClick={onAbrirConviteZap}>
              <MessageCircle size={14} /> Convidar via WhatsApp
            </button>
          )}
          <button type="button" className="btn" onClick={() => void carregar()} disabled={loading || busy}>
            <RefreshCw size={14} /> Atualizar
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="kpi-grid">
        <div className="kpi-card kpi-left-info">
          <div className="kpi-label">🏢 Empresas Totais</div>
          <div className="kpi-value">{kpis.total}</div>
        </div>
        <div className="kpi-card kpi-left-ok">
          <div className="kpi-label">✅ Licenças Ativas / Trial</div>
          <div className="kpi-value" style={{ color: '#34d399' }}>
            {kpis.ativas} <span style={{ fontSize: 12, color: '#fbbf24' }}>({kpis.trial} trial)</span>
          </div>
        </div>
        <div className="kpi-card kpi-left-warn">
          <div className="kpi-label">⏳ Vencendo (7d) / Bloq.</div>
          <div className="kpi-value" style={{ color: '#fbbf24' }}>
            {kpis.vencendo7d} <span style={{ fontSize: 12, color: '#f87171' }}>({kpis.bloqueadas} bloq.)</span>
          </div>
        </div>
        <div className="kpi-card kpi-left-ok">
          <div className="kpi-label">💰 Receita Mensal Estimada ({kpis.usuariosTotal} users)</div>
          <div className="kpi-value" style={{ color: '#38bdf8' }}>
            {formatarMoeda(kpis.mrr)}
          </div>
        </div>
      </div>

      {/* Sub-abas */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className={`btn ${subAba === 'licencas' ? 'btn-primary' : ''}`} onClick={() => setSubAba('licencas')}>
          <Building2 size={15} /> Licenças &amp; Empresas ({kpis.total})
        </button>
        <button type="button" className={`btn ${subAba === 'usuarios' ? 'btn-primary' : ''}`} onClick={() => setSubAba('usuarios')}>
          <Users size={15} /> Usuários Globais ({kpis.usuariosTotal})
        </button>
        <button type="button" className={`btn ${subAba === 'pagamentos' ? 'btn-primary' : ''}`} onClick={() => setSubAba('pagamentos')}>
          <Receipt size={15} /> Pagamentos &amp; Comprovantes
          {(dados?.comprovantes || []).filter((c) => c.status === 'PENDENTE').length > 0 && (
            <span style={{ marginLeft: 4, padding: '1px 6px', borderRadius: 999, background: '#f59e0b', color: '#0f172a', fontSize: 11, fontWeight: 800 }}>
              {(dados?.comprovantes || []).filter((c) => c.status === 'PENDENTE').length}
            </span>
          )}
        </button>
        <button type="button" className={`btn ${subAba === 'perfil' ? 'btn-primary' : ''}`} onClick={() => setSubAba('perfil')}>
          <Shield size={15} /> Meu Perfil Admin &amp; Config SaaS
        </button>
        <button type="button" className={`btn ${subAba === 'infra' ? 'btn-primary' : ''}`} onClick={() => setSubAba('infra')}>
          <Server size={15} /> Infra &amp; Config Técnica
        </button>
      </div>
    </>
  );
}
