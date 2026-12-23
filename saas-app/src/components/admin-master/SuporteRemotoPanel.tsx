import {
  MessageCircle,
  Save,
  Search,
  Server,
  Shield,
  UserPlus,
  WifiOff,
  X
} from 'lucide-react';
import {
  APP_VERSION_SAAS,
  alternarStatusUsuario,
  derrubarSessoesUsuarioAdmin
} from '../../services/dataRepository';
import {
  saveSupabaseConfig
} from '../../services/supabaseClient';
import {
  saveGoogleClientId
} from '../../services/googleDriveMirrorService';
import type { AdminMasterState } from '../../hooks/useAdminMaster';
import { MasterEvolutionConexaoCard } from './MasterEvolutionConexaoCard';

export function SuporteRemotoPanel({ m }: { m: AdminMasterState }) {
  const {
    sessao,
    onNotify,
    subAba,
    busy,
    setBusy,
    dados,
    suporteAlvo,
    setSuporteAlvo,
    suporteCodigoDigitado,
    setSuporteCodigoDigitado,
    buscaUsr,
    setBuscaUsr,
    filtroEmpUsr,
    setFiltroEmpUsr,
    setModalNovoUsr,
    setUsrEditando,
    setEditUsrNome,
    setEditUsrUsername,
    setEditUsrEmail,
    setEditUsrPerfil,
    setEditUsrSenha,
    cfgMaster,
    setCfgMaster,
    infraSupaUrl,
    setInfraSupaUrl,
    infraSupaKey,
    setInfraSupaKey,
    infraGoogleId,
    setInfraGoogleId,
    carregar,
    usuariosFiltrados,
    mapaEmpresas,
    handleIniciarSuporte,
    handleConfirmarCodigoSuporte,
    handleSalvarConfigMaster,
    setSuporteCodigoEsperado
  } = m;

  return (
    <>
      {subAba === 'usuarios' && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <select
                className="field-select"
                value={filtroEmpUsr}
                onChange={(e) => setFiltroEmpUsr(e.target.value)}
                style={{ minWidth: 250 }}
              >
                <option value="">-- Selecione uma empresa --</option>
                <option value="__TODAS__">🌐 Todas as empresas</option>
                <option value="__ADMIN__">🛡️ Administrador Técnico (Sistema)</option>
                {(dados?.empresas || []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
              <div style={{ position: 'relative', minWidth: 220 }}>
                <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  className="field-input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Buscar usuário, login..."
                  value={buscaUsr}
                  onChange={(e) => setBuscaUsr(e.target.value)}
                />
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setModalNovoUsr(true)}>
              <UserPlus size={15} /> Novo Usuário Global
            </button>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Usuário / Login</th>
                  <th>Empresa</th>
                  <th>Perfil</th>
                  <th>Sessões</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {!filtroEmpUsr ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      Selecione uma empresa acima para visualizar e gerenciar os usuários dela.
                    </td>
                  </tr>
                ) : usuariosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                      Nenhum usuário encontrado para esta seleção.
                    </td>
                  </tr>
                ) : (
                usuariosFiltrados.map((u) => {
                  const empU = mapaEmpresas.get(u.empresa_id);
                  const sessCount = dados?.sessoesPorUsuario[u.id] || 0;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{u.nome}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          @{u.username} {u.email ? `• ${u.email}` : ''}
                        </div>
                      </td>
                      <td style={{ fontSize: 12 }}>{empU?.nome || u.empresa_id}</td>
                      <td>
                        <span className="badge badge-purple">{u.perfil}</span>
                      </td>
                      <td style={{ fontSize: 12 }}>{sessCount > 0 ? `🟢 ${sessCount} ativa(s)` : 'Offline'}</td>
                      <td>
                        <span style={{ fontSize: 12, fontWeight: 700, color: u.ativo ? '#34d399' : '#f87171' }}>
                          {u.ativo ? 'ATIVO' : 'INATIVO'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={() => {
                              setUsrEditando(u);
                              setEditUsrNome(u.nome);
                              setEditUsrUsername(u.username);
                              setEditUsrEmail(u.email || '');
                              setEditUsrPerfil(u.perfil);
                              setEditUsrSenha('');
                            }}
                          >
                            Editar / Senha
                          </button>
                          {u.id !== sessao.usuario.id && (
                            <button
                              type="button"
                              className={`btn btn-xs ${u.ativo ? 'btn-danger' : 'btn-success'}`}
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const res = await alternarStatusUsuario(sessao, u);
                                  onNotify(res.msg, res.ok ? 'success' : 'error');
                                  if (res.ok) await carregar();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              {u.ativo ? 'Bloquear' : 'Ativar'}
                            </button>
                          )}
                          {sessCount > 0 && (
                            <button
                              type="button"
                              className="btn btn-xs"
                              title="Derrubar sessões ativas"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const res = await derrubarSessoesUsuarioAdmin(sessao, u.id);
                                  onNotify(res.msg, res.ok ? 'success' : 'error');
                                  if (res.ok) await carregar();
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              <WifiOff size={12} /> Desconectar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subAba === 'infra' && (
        <form
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}
          onSubmit={async (e) => {
            e.preventDefault();
            saveSupabaseConfig({ url: infraSupaUrl.trim(), anonKey: infraSupaKey.trim() });
            saveGoogleClientId(infraGoogleId.trim());
            await handleSalvarConfigMaster(e);
          }}
        >
          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Server size={17} color="#38bdf8" /> Supabase, Resend, Google &amp; Repositório
            </h3>
            <div>
              <label className="field-label">Supabase Project URL</label>
              <input
                className="field-input"
                placeholder="https://xxxxx.supabase.co"
                value={infraSupaUrl}
                onChange={(e) => setInfraSupaUrl(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Supabase Anon Public Key</label>
              <input
                type="password"
                className="field-input"
                placeholder="eyJ..."
                value={infraSupaKey}
                onChange={(e) => setInfraSupaKey(e.target.value)}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label className="field-label">Domínio Resend</label>
                <input
                  className="field-input"
                  placeholder="meninokaro.com.br"
                  value={cfgMaster.resend_dominio ?? 'meninokaro.com.br'}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, resend_dominio: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Remetente E-mail (From)</label>
                <input
                  className="field-input"
                  placeholder="contato@meninokaro.com.br"
                  value={cfgMaster.resend_remetente ?? 'contato@meninokaro.com.br'}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, resend_remetente: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="field-label">Google OAuth Client ID (Drive / Planilhas)</label>
              <input
                className="field-input"
                placeholder="xxxx.apps.googleusercontent.com"
                value={infraGoogleId}
                onChange={(e) => setInfraGoogleId(e.target.value)}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 8 }}>
              <div>
                <label className="field-label">Repositório GitHub</label>
                <input
                  className="field-input"
                  placeholder="MENINOKARO/GESTAO-DE-DEPOSITO-BAR"
                  value={cfgMaster.github_repo ?? 'MENINOKARO/GESTAO-DE-DEPOSITO-BAR'}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, github_repo: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Versão App</label>
                <input
                  className="field-input"
                  value={cfgMaster.versao_minima || APP_VERSION_SAAS}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, versao_minima: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <MessageCircle size={17} color="#34d399" /> Evolution API (WhatsApp Global / Padrão)
            </h3>
            <div>
              <label className="field-label">URL Base Evolution API</label>
              <input
                className="field-input"
                placeholder="https://sua-evolution-api.com"
                value={cfgMaster.evolution_api_url || ''}
                onChange={(e) => setCfgMaster({ ...cfgMaster, evolution_api_url: e.target.value })}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label className="field-label">Instância Padrão</label>
                <input
                  className="field-input"
                  placeholder="Ex.: mk-gestao"
                  value={cfgMaster.evolution_instancia_padrao || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, evolution_instancia_padrao: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">API Key Global</label>
                <input
                  type="password"
                  className="field-input"
                  placeholder="Global API Key"
                  value={cfgMaster.evolution_api_key || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, evolution_api_key: e.target.value })}
                />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label className="field-label">Download Windows (.exe)</label>
                <input
                  className="field-input"
                  placeholder="https://drive.google.com/..."
                  value={cfgMaster.link_atualizacao_win || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, link_atualizacao_win: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Download Android (.apk)</label>
                <input
                  className="field-input"
                  placeholder="https://drive.google.com/..."
                  value={cfgMaster.link_atualizacao_android || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, link_atualizacao_android: e.target.value })}
                />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label className="field-label">Download Apple iOS (.ipa / TestFlight)</label>
                <input
                  className="field-input"
                  placeholder="https://testflight.apple.com/... ou link .ipa"
                  value={cfgMaster.link_atualizacao_ios || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, link_atualizacao_ios: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Link Geral / Fallback</label>
                <input
                  className="field-input"
                  placeholder="https://..."
                  value={cfgMaster.link_atualizacao || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, link_atualizacao: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="field-label">Notas da Versão (exibido no aviso ao usuário)</label>
              <input
                className="field-input"
                placeholder="Ex.: Melhorias no PDV, Delivery e Notificações Mobile"
                value={cfgMaster.notas_versao || ''}
                onChange={(e) => setCfgMaster({ ...cfgMaster, notas_versao: e.target.value })}
              />
            </div>
            <MasterEvolutionConexaoCard
              url={cfgMaster.evolution_api_url || ''}
              instance={cfgMaster.evolution_instancia_padrao || 'mk-gestao'}
              apiKey={cfgMaster.evolution_api_key || ''}
              empresaId={sessao.unidadeAtivaId}
              onNotify={onNotify}
            />
            <div style={{ marginTop: 'auto', paddingTop: 8 }}>
              <button type="submit" className="btn btn-success" disabled={busy} style={{ width: '100%' }}>
                <Save size={15} /> Salvar Todas Configurações Técnicas
              </button>
            </div>
          </div>
        </form>
      )}

      {/* MODAL AUTORIZAÇÃO DE SUPORTE TÉCNICO */}
      {suporteAlvo && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 440, width: '100%', borderColor: 'rgba(139,92,246,0.5)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={18} color="#c4b5fd" />
                <span>Autorização de Suporte Técnico</span>
              </h3>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => {
                  setSuporteAlvo(null);
                  setSuporteCodigoEsperado('');
                  setSuporteCodigoDigitado('');
                }}
              >
                <X size={14} />
              </button>
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.45 }}>
              Um código de confirmação foi enviado para o <strong>Telegram do Dono</strong> da empresa{' '}
              <strong>{suporteAlvo.nome}</strong>. Solicite o código ao cliente e digite abaixo para liberar o acesso:
            </p>

            <form style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={handleConfirmarCodigoSuporte}>
              <div>
                <label className="field-label">Código de Autorização *</label>
                <input
                  className="field-input"
                  inputMode="numeric"
                  autoFocus
                  required
                  maxLength={6}
                  placeholder="Digite o código informado pelo Dono"
                  value={suporteCodigoDigitado}
                  onChange={(e) => setSuporteCodigoDigitado(e.target.value)}
                  style={{ fontSize: 18, letterSpacing: '0.2em', textAlign: 'center', fontWeight: 700 }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void handleIniciarSuporte(suporteAlvo)}
                >
                  Reenviar Código
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setSuporteAlvo(null);
                      setSuporteCodigoEsperado('');
                      setSuporteCodigoDigitado('');
                    }}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={busy || !suporteCodigoDigitado.trim()}>
                    Confirmar Acesso
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
