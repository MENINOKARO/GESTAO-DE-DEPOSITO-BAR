import {
  Save,
  Shield,
  ShieldAlert
} from 'lucide-react';
import type { AdminMasterState } from '../../hooks/useAdminMaster';

export function PerfilConfigSaasPanel({ m }: { m: AdminMasterState }) {
  const {
    subAba,
    busy,
    admUsername,
    setAdmUsername,
    admNome,
    setAdmNome,
    admEmail,
    setAdmEmail,
    admSenha,
    setAdmSenha,
    cfgMaster,
    setCfgMaster,
    handleSalvarPerfilAdmin,
    handleSalvarConfigMaster
  } = m;

  return (
    <>
      {subAba === 'perfil' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
          <div className="panel-card">
            <h3 style={{ fontSize: 16, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={17} color="#c4b5fd" /> Alterar Meu Usuário &amp; Senha (ADMIN)
            </h3>
            <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={handleSalvarPerfilAdmin}>
              <div>
                <label className="field-label">Login / Usuário ADMIN *</label>
                <input className="field-input" required value={admUsername} onChange={(e) => setAdmUsername(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Nome Completo *</label>
                <input className="field-input" required value={admNome} onChange={(e) => setAdmNome(e.target.value)} />
              </div>
              <div>
                <label className="field-label">E-mail</label>
                <input type="email" className="field-input" value={admEmail} onChange={(e) => setAdmEmail(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Nova Senha (deixe em branco para manter)</label>
                <input type="password" className="field-input" placeholder="Mínimo 4 caracteres" value={admSenha} onChange={(e) => setAdmSenha(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Save size={15} /> Salvar Dados do ADMIN
              </button>
            </form>
          </div>

          <div className="panel-card">
            <h3 style={{ fontSize: 16, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={17} color="#fbbf24" /> Parâmetros Comerciais, Alertas &amp; Versão
            </h3>
            <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={handleSalvarConfigMaster}>
              <div>
                <label className="field-label">Modo de Cobrança SaaS</label>
                <select
                  className="field-select"
                  value={cfgMaster.modo_cobranca || 'POR_MOVIMENTACAO'}
                  onChange={(e) =>
                    setCfgMaster({
                      ...cfgMaster,
                      modo_cobranca: e.target.value as 'POR_MOVIMENTACAO' | 'FIXO_POR_PLANO'
                    })
                  }
                >
                  <option value="POR_MOVIMENTACAO">Por Movimentação Mensal (Sistema Completo)</option>
                  <option value="FIXO_POR_PLANO">Fixo por Plano (Start / Pro / Enterprise)</option>
                </select>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: '#34d399' }}>
                  Faixas por Movimentação Mensal (Editáveis)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="field-label">Faixa 1 — Até (R$)</label>
                    <input
                      type="number"
                      className="field-input"
                      value={cfgMaster.faixa1_limite ?? 15000}
                      onChange={(e) => setCfgMaster({ ...cfgMaster, faixa1_limite: Number(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label className="field-label">Faixa 1 — Mensalidade (R$)</label>
                    <input
                      type="number"
                      className="field-input"
                      value={cfgMaster.faixa1_valor ?? 120}
                      onChange={(e) => setCfgMaster({ ...cfgMaster, faixa1_valor: Number(e.target.value) || 0 })}
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="field-label">Faixa 2 — Até (R$)</label>
                    <input
                      type="number"
                      className="field-input"
                      value={cfgMaster.faixa2_limite ?? 40000}
                      onChange={(e) => setCfgMaster({ ...cfgMaster, faixa2_limite: Number(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label className="field-label">Faixa 2 — Mensalidade (R$)</label>
                    <input
                      type="number"
                      className="field-input"
                      value={cfgMaster.faixa2_valor ?? 200}
                      onChange={(e) => setCfgMaster({ ...cfgMaster, faixa2_valor: Number(e.target.value) || 0 })}
                    />
                  </div>
                </div>
                <div>
                  <label className="field-label">Faixa 3 (Acima da Faixa 2) — Mensalidade (R$)</label>
                  <input
                    type="number"
                    className="field-input"
                    value={cfgMaster.faixa3_valor ?? 300}
                    onChange={(e) => setCfgMaster({ ...cfgMaster, faixa3_valor: Number(e.target.value) || 0 })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Start (R$)</label>
                  <input type="number" className="field-input" value={cfgMaster.valor_start} onChange={(e) => setCfgMaster({ ...cfgMaster, valor_start: Number(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="field-label">Pro (R$)</label>
                  <input type="number" className="field-input" value={cfgMaster.valor_pro} onChange={(e) => setCfgMaster({ ...cfgMaster, valor_pro: Number(e.target.value) || 0 })} />
                </div>
                <div>
                  <label className="field-label">Enterprise (R$)</label>
                  <input type="number" className="field-input" value={cfgMaster.valor_enterprise} onChange={(e) => setCfgMaster({ ...cfgMaster, valor_enterprise: Number(e.target.value) || 0 })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Sua Chave PIX (Recebimento)</label>
                  <input className="field-input" value={cfgMaster.chave_pix_admin} onChange={(e) => setCfgMaster({ ...cfgMaster, chave_pix_admin: e.target.value })} />
                </div>
                <div>
                  <label className="field-label">WhatsApp Suporte (55...)</label>
                  <input className="field-input" value={cfgMaster.whatsapp_suporte} onChange={(e) => setCfgMaster({ ...cfgMaster, whatsapp_suporte: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="field-label">Site da Minha Empresa (Rodapé das Impressões)</label>
                <input
                  className="field-input"
                  placeholder="Ex.: www.meninokaro.com.br"
                  value={cfgMaster.site_empresa_master || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, site_empresa_master: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Instagram Master (Rodapé)</label>
                  <input
                    className="field-input"
                    placeholder="Ex.: @meninokaro"
                    value={cfgMaster.instagram_master || ''}
                    onChange={(e) => setCfgMaster({ ...cfgMaster, instagram_master: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Facebook Master (Rodapé)</label>
                  <input
                    className="field-input"
                    placeholder="Ex.: fb.com/meninokaro"
                    value={cfgMaster.facebook_master || ''}
                    onChange={(e) => setCfgMaster({ ...cfgMaster, facebook_master: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Telegram Master (Rodapé)</label>
                  <input
                    className="field-input"
                    placeholder="Ex.: @meninokarotech"
                    value={cfgMaster.telegram_master || ''}
                    onChange={(e) => setCfgMaster({ ...cfgMaster, telegram_master: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">WhatsApp Master (Rodapé)</label>
                  <input
                    className="field-input"
                    placeholder="Ex.: (71) 99999-9999"
                    value={cfgMaster.whatsapp_master || ''}
                    onChange={(e) => setCfgMaster({ ...cfgMaster, whatsapp_master: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="field-label">Link Checkout Online (PIX / Cartão / Boleto — Opcional)</label>
                <input className="field-input" placeholder="https://..." value={cfgMaster.link_checkout_pix} onChange={(e) => setCfgMaster({ ...cfgMaster, link_checkout_pix: e.target.value })} />
              </div>
              <div>
                <label className="field-label">Formas de Pagamento Aceitas para Comprovação</label>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', paddingTop: 4 }}>
                  {['PIX', 'Cartão', 'Boleto', 'Transferência'].map((fp) => {
                    const ativas = cfgMaster.formas_pagamento_ativas || ['PIX', 'Cartão', 'Boleto', 'Transferência'];
                    const marcada = ativas.includes(fp);
                    return (
                      <label key={fp} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={marcada}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...ativas, fp]
                              : ativas.filter((x) => x !== fp);
                            setCfgMaster({ ...cfgMaster, formas_pagamento_ativas: next });
                          }}
                        />
                        {fp}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="field-label">Instruções / Dados Bancários para Pagamento (Opcional)</label>
                <textarea
                  className="field-input"
                  rows={2}
                  placeholder="Ex.: Banco Inter, Ag 0001, CC 12345-6 ou link do boleto..."
                  value={cfgMaster.instrucoes_pagamento || ''}
                  onChange={(e) => setCfgMaster({ ...cfgMaster, instrucoes_pagamento: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Bot Token Telegram (Admin)</label>
                  <input type="password" className="field-input" value={cfgMaster.telegram_bot_token_admin} onChange={(e) => setCfgMaster({ ...cfgMaster, telegram_bot_token_admin: e.target.value })} />
                </div>
                <div>
                  <label className="field-label">Chat ID Telegram (Admin)</label>
                  <input className="field-input" value={cfgMaster.telegram_chat_id_admin} onChange={(e) => setCfgMaster({ ...cfgMaster, telegram_chat_id_admin: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Versão Mínima</label>
                  <input className="field-input" value={cfgMaster.versao_minima} onChange={(e) => setCfgMaster({ ...cfgMaster, versao_minima: e.target.value })} />
                </div>
                <div>
                  <label className="field-label">Link Download Atualização</label>
                  <input className="field-input" placeholder="https://..." value={cfgMaster.link_atualizacao} onChange={(e) => setCfgMaster({ ...cfgMaster, link_atualizacao: e.target.value })} />
                </div>
              </div>
              <button type="submit" className="btn btn-success" disabled={busy}>
                <Save size={15} /> Salvar Parâmetros SaaS
              </button>
            </form>
          </div>
        </div>
      )}

    </>
  );
}
