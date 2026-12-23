import { Download, Monitor, RefreshCw, Smartphone } from 'lucide-react';
import type { ConfigMasterSaas } from '../../types/domain';
import { APP_VERSION_SAAS } from '../../services/dataRepository';

interface Props {
  configMaster: ConfigMasterSaas | null;
}

export function AtualizacoesAppCard({ configMaster }: Props) {
  const versaoDisponivel = String(configMaster?.versao_minima || APP_VERSION_SAAS).trim();
  const temNovaVersao = versaoDisponivel.localeCompare(APP_VERSION_SAAS, undefined, { numeric: true }) > 0;
  const urlWin = String(configMaster?.link_atualizacao_win || configMaster?.link_atualizacao || '').trim();
  const urlAndroid = String(configMaster?.link_atualizacao_android || '').trim();
  const urlIos = String(configMaster?.link_atualizacao_ios || '').trim();

  return (
    <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8, margin: 0, color: '#38bdf8' }}>
            <Download size={17} /> Aplicativos &amp; Atualizações (Windows, Android e Apple)
          </h3>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Versão em uso: <strong>v{APP_VERSION_SAAS}</strong> • Última publicada: <strong>v{versaoDisponivel}</strong>
          </div>
        </div>
        <span className={`badge ${temNovaVersao ? 'badge-warn' : 'badge-ok'}`} style={{ fontSize: 11 }}>
          {temNovaVersao ? `🚀 Nova versão v${versaoDisponivel} disponível` : '✅ Sistema Atualizado'}
        </span>
      </div>

      {configMaster?.notas_versao && (
        <div
          style={{
            fontSize: 12,
            color: '#bae6fd',
            background: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            borderRadius: 8,
            padding: '8px 10px'
          }}
        >
          <strong>Novidades:</strong> {configMaster.notas_versao}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {urlWin && (
          <a href={urlWin} target="_blank" rel="noreferrer" className="btn btn-sm btn-primary" style={{ textDecoration: 'none' }}>
            <Monitor size={14} /> Baixar Windows (.exe)
          </a>
        )}
        {urlAndroid && (
          <a href={urlAndroid} target="_blank" rel="noreferrer" className="btn btn-sm btn-success" style={{ textDecoration: 'none' }}>
            <Smartphone size={14} /> Baixar Android (.apk)
          </a>
        )}
        {urlIos ? (
          <a href={urlIos} target="_blank" rel="noreferrer" className="btn btn-sm" style={{ textDecoration: 'none', borderColor: '#cbd5e1' }}>
            <Smartphone size={14} /> Baixar Apple iOS (.ipa)
          </a>
        ) : (
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)', alignSelf: 'center' }}>
            Apple iOS: use Safari → Compartilhar → Adicionar à Tela de Início (ou link TestFlight quando publicado).
          </span>
        )}
        <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
          <RefreshCw size={13} /> Recarregar Web
        </button>
      </div>
    </div>
  );
}
