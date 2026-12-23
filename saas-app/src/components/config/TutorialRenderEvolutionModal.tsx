import { useState } from 'react';
import { BookOpen, Check, Copy, RefreshCw, X } from 'lucide-react';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  onNotify: (msg: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
}

function gerarChaveApiAleatoria(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `MK-EVO-${hex}`;
}

export function TutorialRenderEvolutionModal({ aberto, onFechar, onNotify }: Props) {
  const [chaveSugerida, setChaveSugerida] = useState(() => gerarChaveApiAleatoria());
  const [copiadoId, setCopiadoId] = useState('');

  if (!aberto) return null;

  function copiar(id: string, texto: string, label: string) {
    void navigator.clipboard.writeText(texto);
    setCopiadoId(id);
    onNotify(`${label} copiado!`, 'success');
    setTimeout(() => setCopiadoId((atual) => (atual === id ? '' : atual)), 1800);
  }

  const variaveis = [
    {
      id: 'auth',
      name: 'AUTHENTICATION_API_KEY',
      value: chaveSugerida,
      dica: 'Senha secreta da sua API. Você vai colar essa mesma chave depois no campo API Key aqui do MK Gestão 360°.'
    },
    {
      id: 'client',
      name: 'CONFIG_SESSION_PHONE_CLIENT',
      value: 'MK Gestao 360',
      dica: 'Nome que aparecerá no seu celular em WhatsApp → Aparelhos conectados.'
    },
    {
      id: 'phone',
      name: 'CONFIG_SESSION_PHONE_NAME',
      value: 'Chrome',
      dica: 'Identificação do navegador exibida na sessão do WhatsApp.'
    },
    {
      id: 'del',
      name: 'DEL_INSTANCE',
      value: 'false',
      dica: 'Evita que a instância seja apagada automaticamente se houver queda temporária.'
    },
    {
      id: 'db',
      name: 'DATABASE_ENABLED',
      value: 'false',
      dica: 'Mantém a instância leve no plano Free sem precisar configurar banco Postgres separado.'
    }
  ];

  return (
    <div className="modal-overlay" style={{ zIndex: 95 }}>
      <div
        className="panel-card modal-panel-scroll"
        style={{ maxWidth: 740, width: '100%', maxHeight: '92vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 8, color: '#6ee7b7' }}>
            <BookOpen size={18} /> Passo a Passo: Criar Servidor WhatsApp Próprio no Render (Grátis)
          </h3>
          <button type="button" className="btn btn-xs" onClick={onFechar} aria-label="Fechar">
            <X size={15} />
          </button>
        </div>

        <div style={{ fontSize: 12.5, lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border-subtle)' }}>
            <strong>Passo 1 — Criar conta gratuita no Render:</strong>
            <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
              Acesse <a href="https://dashboard.render.com/" target="_blank" rel="noopener noreferrer" style={{ color: '#38bdf8' }}>https://dashboard.render.com/</a> e entre com sua conta <strong>Google</strong> ou <strong>GitHub</strong> (plano <strong>Hobby / Free</strong>, sem precisar de cartão de crédito).
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border-subtle)' }}>
            <strong>Passo 2 — Criar Web Service por Imagem Docker:</strong>
            <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
              No painel do Render, clique em <strong>New +</strong> → <strong>Web Service</strong> → escolha a opção <strong>Existing Image</strong> (ou <em>Deploy an existing image from a registry</em>). No campo <strong>Image URL</strong>, cole exatamente:
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              <code style={{ background: 'rgba(2, 6, 23, 0.85)', padding: '6px 10px', borderRadius: 6, color: '#38bdf8', fontWeight: 700 }}>
                evoapicloud/evolution-api:v2.3.8
              </code>
              <button type="button" className="btn btn-xs" onClick={() => copiar('img', 'evoapicloud/evolution-api:v2.3.8', 'Imagem Docker')}>
                {copiadoId === 'img' ? <Check size={12} /> : <Copy size={12} />} Copiar Imagem
              </button>
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border-subtle)' }}>
            <strong>Passo 3 — Nome, Região e Plano Free:</strong>
            <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
              • Em <strong>Name</strong>, digite um nome para o seu servidor (ex.: <code>whatsapp-minhaempresa</code>).<br />
              • Em <strong>Region</strong>, escolha <code>Oregon (US West)</code> ou <code>Ohio (US East)</code>.<br />
              • Em <strong>Instance Type</strong>, selecione <strong>Free ($0 / month)</strong>.
            </div>
          </div>

          <div style={{ padding: '12px', borderRadius: 10, background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(52, 211, 153, 0.35)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ color: '#6ee7b7', fontSize: 13.5 }}>Passo 4 — Preencher Variáveis de Ambiente (Environment Variables):</strong>
              <button type="button" className="btn btn-xs" onClick={() => setChaveSugerida(gerarChaveApiAleatoria())}>
                <RefreshCw size={11} /> Gerar Nova Chave
              </button>
            </div>
            <p style={{ color: 'var(--text-muted)', margin: '6px 0 8px 0' }}>
              Role até a seção <strong>Environment Variables</strong>. Para cada item abaixo, clique em <strong>+ Add Environment Variable</strong>, cole o <strong>Name</strong> (campo da esquerda) e o <strong>Value</strong> (campo da direita):
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {variaveis.map((v) => (
                <div
                  key={v.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.78)',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>Name:</span>
                      <code style={{ color: '#fde68a', fontWeight: 700 }}>{v.name}</code>
                      <button type="button" className="btn btn-xs" onClick={() => copiar(`n-${v.id}`, v.name, 'Name')}>
                        {copiadoId === `n-${v.id}` ? <Check size={11} /> : <Copy size={11} />}
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>Value:</span>
                      <code style={{ color: '#6ee7b7', fontWeight: 700 }}>{v.value}</code>
                      <button type="button" className="btn btn-xs" onClick={() => copiar(`v-${v.id}`, v.value, 'Value')}>
                        {copiadoId === `v-${v.id}` ? <Check size={11} /> : <Copy size={11} />}
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{v.dica}</div>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.35)', fontSize: 12, color: '#fde68a' }}>
              <strong>Dica sobre SERVER_URL:</strong> Clique primeiro em <strong>Deploy Web Service</strong>. Assim que o Render gerar o link do seu serviço no topo (ex.: <code>https://whatsapp-minhaempresa.onrender.com</code>), entre no menu lateral <strong>Environment</strong> → <strong>+ Add Environment Variable</strong>, adicione <code>SERVER_URL</code> com esse link (sem barra <code>/</code> no final) e clique em <strong>Save, rebuild, and deploy</strong>.
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border-subtle)' }}>
            <strong>Passo 5 — Aguardar ficar <code>Live</code>:</strong>
            <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
              Aguarde ~2 minutos até o status verde <strong>Live</strong> aparecer e copie a URL <code>https://....onrender.com</code> exibida logo abaixo do nome do serviço.
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(15, 23, 42, 0.55)', border: '1px solid var(--border-subtle)' }}>
            <strong>Passo 6 — Conectar aqui no MK Gestão 360°:</strong>
            <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
              1. Feche esta janela e preencha os 3 campos de <strong>WhatsApp Delivery Automático</strong>:<br />
              • <strong>URL:</strong> a URL <code>https://....onrender.com</code> do Render<br />
              • <strong>Instância:</strong> um nome curto sem espaços (ex.: <code>mk-minhaempresa</code>)<br />
              • <strong>API Key:</strong> a mesma <code>AUTHENTICATION_API_KEY</code> do Passo 4<br />
              2. Clique em <strong>Salvar Integrações</strong> e depois em <strong>Gerar QR Code WhatsApp</strong> para ler com o celular.<br />
              <span style={{ color: '#94a3b8' }}>Obs.: No plano Free do Render, o servidor hiberna após 15 min sem uso (~50s para acordar), mas o MK Gestão 360° envia keep-alive automático a cada 10 min enquanto configurado.</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onFechar}>
            Entendi, voltar às Configurações
          </button>
        </div>
      </div>
    </div>
  );
}
