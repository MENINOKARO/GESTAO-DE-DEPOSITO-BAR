import { useState } from 'react';
import {
  BookOpen,
  Copy,
  Database,
  ExternalLink,
  MessageCircle,
  QrCode,
  RefreshCw,
  Save,
  Send
} from 'lucide-react';
import type { ConfigTabState } from '../../hooks/useConfigTab';
import { TutorialRenderEvolutionModal } from './TutorialRenderEvolutionModal';

export function ConfigIntegracoesBotDrive({ cfg }: { cfg: ConfigTabState }) {
  const [tutorialRenderAberto, setTutorialRenderAberto] = useState(false);
  const {
    emp,
    isAdmin,
    telegramToken,
    setTelegramToken,
    telegramChatId,
    setTelegramChatId,
    telegramDirtyRef,
    empresaDirtyRef,
    driveUrl,
    setDriveUrl,
    spreadsheetUrl,
    setSpreadsheetUrl,
    webappUrl,
    setWebappUrl,
    supaUrl,
    setSupaUrl,
    supaKey,
    setSupaKey,
    qrTelegramDataUrl,
    linkBotTelegram,
    evoUrl,
    setEvoUrl,
    evoInstance,
    setEvoInstance,
    evoApiKey,
    setEvoApiKey,
    evoQrBase64,
    evoConectado,
    evoStatusMsg,
    busy,
    handleConectarWhatsAppEvolution,
    handleResetarSessaoWhatsAppEvolution,
    handleTestarWhatsAppEvolution,
    handleAtivarBotPedidosTelegram,
    handleGerarQrTelegram,
    handleDetectarChatId,
    handleCriarPlanilhaEspelhoSemOAuth,
    handleSalvarEmpresa,
    handleSincronizarBridgeAgora,
    handleTestarTelegram,
    handleSalvarETestarSupabase,
    handleCopiarSchemaSql,
    extras
  } = cfg;

  return (
    <>
<form onSubmit={handleSalvarEmpresa} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* 4. TELEGRAM BOT */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ fontSize: 16, marginBottom: 4 }}>✈️ Telegram Bot (Atendimento &amp; Notificações)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Telegram Bot Token (Integrado)</label>
              <input
                type="password"
                className="field-input"
                placeholder="123456:ABC..."
                value={telegramToken}
                onChange={(e) => {
                  telegramDirtyRef.current = true;
                  setTelegramToken(e.target.value);
                }}
              />
            </div>
            <div>
              <label className="field-label">Telegram Chat ID do Dono</label>
              <input
                className="field-input"
                placeholder="Ex: 528901234"
                value={telegramChatId}
                onChange={(e) => {
                  telegramDirtyRef.current = true;
                  setTelegramChatId(e.target.value);
                }}
              />
            </div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(56, 189, 248, 0.08)',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <div style={{ fontSize: 11.5, color: '#bae6fd', lineHeight: 1.4 }}>
              <strong>Passo a passo:</strong> 1) Crie o bot no <code>@BotFather</code> e cole o Token acima → 2) Clique em <strong>QR Code p/ Conectar</strong> e aperte <em>Começar</em> no Telegram → 3) Clique em <strong>Detectar ID Automaticamente</strong>.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <a
                href="https://t.me/BotFather"
                target="_blank"
                rel="noreferrer"
                className="btn btn-xs"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={12} /> Criar Bot no @BotFather
              </a>
              <button type="button" className="btn btn-xs btn-primary" disabled={busy} onClick={() => void handleGerarQrTelegram()}>
                <QrCode size={12} /> QR Code p/ Conectar
              </button>
              <button type="button" className="btn btn-xs btn-success" disabled={busy} onClick={() => void handleDetectarChatId()}>
                Detectar ID Automaticamente
              </button>
              <button type="button" className="btn btn-xs" disabled={busy} onClick={() => void handleAtivarBotPedidosTelegram()}>
                Ativar Bot Delivery (Telegram)
              </button>
              <button type="button" className="btn btn-xs" onClick={handleTestarTelegram} disabled={busy}>
                <Send size={12} color="#38bdf8" /> Testar Envio Telegram
              </button>
            </div>
            {qrTelegramDataUrl && (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 4 }}>
                <img src={qrTelegramDataUrl} alt="QR Code Telegram" style={{ width: 120, height: 120, borderRadius: 8, background: '#fff', padding: 4 }} />
                <div style={{ fontSize: 12, color: '#cbd5e1', maxWidth: 280 }}>
                  <div>1. Aponte a câmera do celular para o QR Code (ou clique abaixo).</div>
                  <div>2. Aperte <strong>Começar (Start)</strong> no Telegram.</div>
                  <div>3. Clique em <strong>Detectar ID Automaticamente</strong>.</div>
                  {linkBotTelegram && (
                    <a href={linkBotTelegram} target="_blank" rel="noreferrer" style={{ color: '#38bdf8', display: 'inline-block', marginTop: 4 }}>
                      Abrir no Telegram
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
              <Save size={14} /> Salvar Telegram
            </button>
          </div>
        </div>

        {/* 5. WHATSAPP (EVOLUTION API) */}
        <div
          className="panel-card"
          style={{
            borderColor: 'rgba(16, 185, 129, 0.28)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ fontSize: 16, color: '#6ee7b7', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <MessageCircle size={16} /> WhatsApp Delivery Automático (Evolution API)
              {evoConectado && <span style={{ color: '#34d399', fontSize: 12 }}>• Conectado</span>}
            </h3>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-xs btn-primary" disabled={busy} onClick={() => void handleConectarWhatsAppEvolution()}>
                <QrCode size={12} /> Gerar QR Code WhatsApp
              </button>
              <button type="button" className="btn btn-xs btn-warning" disabled={busy} onClick={() => void handleResetarSessaoWhatsAppEvolution()}>
                Resetar Sessão
              </button>
              <button type="button" className="btn btn-xs btn-success" disabled={busy} onClick={() => void handleTestarWhatsAppEvolution()}>
                <Send size={12} /> Testar WhatsApp
              </button>
              <button type="button" className="btn btn-xs" onClick={() => setTutorialRenderAberto(true)}>
                <BookOpen size={12} /> Tutorial: Servidor no Render
              </button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 8 }}>
            <input
              className="field-input"
              style={{ fontSize: 12 }}
              placeholder="URL Evolution API (https://...)"
              value={evoUrl}
              onChange={(e) => setEvoUrl(e.target.value)}
            />
            <input
              className="field-input"
              style={{ fontSize: 12 }}
              placeholder="Instância (ex.: mk-loja)"
              value={evoInstance}
              onChange={(e) => setEvoInstance(e.target.value)}
            />
            <input
              type="password"
              className="field-input"
              style={{ fontSize: 12 }}
              placeholder="API Key Evolution"
              value={evoApiKey}
              onChange={(e) => setEvoApiKey(e.target.value)}
            />
          </div>
          {evoStatusMsg && (
            <div
              style={{
                fontSize: 12,
                padding: '6px 10px',
                borderRadius: 8,
                background: evoConectado ? 'rgba(16, 185, 129, 0.12)' : 'rgba(56, 189, 248, 0.1)',
                border: evoConectado
                  ? '1px solid rgba(16, 185, 129, 0.3)'
                  : '1px solid rgba(56, 189, 248, 0.25)',
                color: evoConectado ? '#6ee7b7' : '#bae6fd'
              }}
            >
              {evoStatusMsg}
            </div>
          )}
          {evoQrBase64 && (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 4 }}>
              <img
                src={evoQrBase64.startsWith('data:') ? evoQrBase64 : `data:image/png;base64,${evoQrBase64}`}
                alt="QR Code WhatsApp"
                style={{ width: 140, height: 140, borderRadius: 8, background: '#fff', padding: 4 }}
              />
              <div style={{ fontSize: 12, color: '#cbd5e1', maxWidth: 280, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div>
                  Abra o <strong>WhatsApp</strong> no celular → <strong>Dispositivos Conectados</strong> → aponte para o QR Code para ativar o robô de pedidos!
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  O QR Code renova automaticamente a cada ~45s enquanto aguarda pareamento.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 7. GOOGLE DRIVE & PLANILHA ESPELHO */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ fontSize: 16, color: '#a7f3d0' }}>📊 Google Drive &amp; Planilha Espelho</h3>
            <button
              type="button"
              className="btn btn-xs btn-success"
              disabled={busy}
              onClick={() => void handleCriarPlanilhaEspelhoSemOAuth()}
            >
              📊 Criar Planilha Espelho
            </button>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="field-label">URL da Pasta Google Drive (DRIVE_URL)</label>
              {driveUrl.trim() && (
                <a
                  href={driveUrl.trim()}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 11.5, color: '#38bdf8', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', fontWeight: 600 }}
                >
                  <ExternalLink size={12} /> Abrir Drive
                </a>
              )}
            </div>
            <input
              className="field-input"
              placeholder="https://drive.google.com/drive/folders/..."
              value={driveUrl}
              onChange={(e) => {
                empresaDirtyRef.current = true;
                setDriveUrl(e.target.value);
              }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="field-label">URL da Planilha Oficial (SPREADSHEET_URL)</label>
              {spreadsheetUrl.trim() && (
                <a
                  href={spreadsheetUrl.trim()}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    const wUrl = webappUrl.trim() || extras?.webappUrl || '';
                    if (wUrl && wUrl.startsWith('http')) {
                      void fetch(wUrl, {
                        method: 'POST',
                        mode: 'no-cors',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({
                          action: 'LIBERAR_ACESSO_PAINEL',
                          empresa_id: emp.id,
                          session_token: cfg.sessao.token
                        })
                      }).catch(() => null);
                    }
                  }}
                  style={{ fontSize: 11.5, color: '#34d399', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', fontWeight: 600 }}
                >
                  <ExternalLink size={12} /> Abrir Planilha
                </a>
              )}
            </div>
            <input
              className="field-input"
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={spreadsheetUrl}
              onChange={(e) => {
                empresaDirtyRef.current = true;
                setSpreadsheetUrl(e.target.value);
              }}
            />
          </div>

          {isAdmin && (
            <div>
              <label className="field-label">URL do Bridge Apps Script / Telegram (WEBAPP_URL)</label>
              <input
                className="field-input"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={webappUrl}
                onChange={(e) => setWebappUrl(e.target.value)}
              />
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-success"
              onClick={handleSincronizarBridgeAgora}
              disabled={busy}
            >
              <RefreshCw size={14} /> 🔄 Sincronizar Planilha ↔ Supabase Agora
            </button>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
              <Save size={14} /> Salvar Links
            </button>
          </div>
        </div>

<div style={{ display: 'flex', justifyContent: 'flex-end' }}>
  <button type="submit" className="btn btn-primary" disabled={busy}><Save size={15} /> {busy ? 'Salvando...' : 'Salvar Integrações'}</button>
</div>
</form>
      {/* 2. BANCO DE DADOS SUPABASE (CAMINHO A - CÓDIGO PROTEGIDO - EXCLUSIVO ADMIN) */}
      {isAdmin && (
        <div className="panel-card">
          <h3 style={{ fontSize: 16, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Database size={16} color="#34d399" />
            <span>Banco de Dados SaaS (Supabase Multi-Tenant)</span>
          </h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.45 }}>
            Toda a inteligência e regras ficam protegidas no seu aplicativo e PostgreSQL. Use apenas a URL e a{' '}
            <strong>Anon Key pública</strong>.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label className="field-label">Project URL</label>
              <input
                className="field-input"
                placeholder="https://xxxxx.supabase.co"
                value={supaUrl}
                onChange={(e) => setSupaUrl(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Anon Public Key</label>
              <input
                type="password"
                className="field-input"
                placeholder="eyJ..."
                value={supaKey}
                onChange={(e) => setSupaKey(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn btn-success" onClick={handleSalvarETestarSupabase} disabled={busy}>
                Testar & Salvar Conexão
              </button>
              <button type="button" className="btn" onClick={handleCopiarSchemaSql}>
                <Copy size={14} /> Copiar Schema SQL v2
              </button>
            </div>
          </div>
        </div>
      )}

      <TutorialRenderEvolutionModal
        aberto={tutorialRenderAberto}
        onFechar={() => setTutorialRenderAberto(false)}
        onNotify={cfg.onNotify}
      />
    </>
  );
}
