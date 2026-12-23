import { useEffect, useState } from 'react';
import { QrCode, RefreshCw, Trash2 } from 'lucide-react';
import {
  acordarEvolutionServer,
  criarOuConectarInstanciaEvolution,
  obterEstadoConexaoEvolution,
  resetarInstanciaEvolution
} from '../../services/whatsappEvolutionService';

interface Props {
  url: string;
  instance: string;
  apiKey: string;
  empresaId: string;
  onNotify: (msg: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function MasterEvolutionConexaoCard({ url, instance, apiKey, empresaId, onNotify }: Props) {
  const [busy, setBusy] = useState(false);
  const [conectado, setConectado] = useState(false);
  const [qrBase64, setQrBase64] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const cfg = {
    url: url.trim(),
    instance: (instance || 'mk-gestao').trim(),
    apiKey: apiKey.trim()
  };

  useEffect(() => {
    if (!qrBase64 || conectado || !cfg.url || !cfg.apiKey) return;
    let ativo = true;
    const timer = setInterval(async () => {
      const state = await obterEstadoConexaoEvolution(cfg);
      if (!ativo) return;
      if (state === 'open') {
        setConectado(true);
        setQrBase64('');
        setStatusMsg(`WhatsApp conectado na instância "${cfg.instance}"!`);
        onNotify(`WhatsApp Master conectado (${cfg.instance})!`, 'success');
      }
    }, 4500);
    return () => {
      ativo = false;
      clearInterval(timer);
    };
  }, [qrBase64, conectado, cfg.url, cfg.instance, cfg.apiKey, onNotify]);

  async function handleGerarQr() {
    if (!cfg.url || !cfg.apiKey) {
      onNotify('Preencha a URL Base e a API Key Global da Evolution API.', 'warning');
      return;
    }
    setBusy(true);
    setStatusMsg('Acordando servidor Render e gerando QR Code...');
    try {
      await acordarEvolutionServer(cfg.url);
      const res = await criarOuConectarInstanciaEvolution(cfg, empresaId, setStatusMsg);
      if (res.conectado) {
        setConectado(true);
        setQrBase64('');
        setStatusMsg(res.msg);
        onNotify(res.msg, 'success');
      } else if (res.qrcodeBase64) {
        setConectado(false);
        setQrBase64(res.qrcodeBase64);
        setStatusMsg(res.msg || 'Leia o QR Code no WhatsApp do seu celular.');
      } else {
        setStatusMsg(res.msg);
        onNotify(res.msg, res.ok ? 'info' : 'warning');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleVerificar() {
    if (!cfg.url || !cfg.apiKey) {
      onNotify('Preencha a URL Base e a API Key Global da Evolution API.', 'warning');
      return;
    }
    setBusy(true);
    setStatusMsg('Verificando conexão no Render...');
    try {
      await acordarEvolutionServer(cfg.url);
      const state = await obterEstadoConexaoEvolution(cfg);
      const ok = state === 'open';
      setConectado(ok);
      if (ok) setQrBase64('');
      const txt = ok
        ? `Conectado (${cfg.instance})`
        : state === 'connecting'
        ? 'Aguardando leitura do QR Code...'
        : `Desconectado (${state})`;
      setStatusMsg(txt);
      onNotify(txt, ok ? 'success' : 'info');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetar() {
    if (!cfg.url || !cfg.apiKey) return;
    setBusy(true);
    setStatusMsg('Resetando sessão WhatsApp...');
    try {
      const res = await resetarInstanciaEvolution(cfg, empresaId, setStatusMsg);
      setConectado(Boolean(res.conectado));
      setQrBase64(res.qrcodeBase64 || '');
      setStatusMsg(res.msg);
      onNotify(res.msg, res.ok ? 'info' : 'warning');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        border: '1px solid rgba(52, 211, 153, 0.3)',
        borderRadius: 10,
        padding: 10,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#a7f3d0' }}>
          Vínculo WhatsApp Master ({cfg.instance})
        </span>
        <span className={`badge ${conectado ? 'badge-ok' : 'badge-warn'}`} style={{ fontSize: 11 }}>
          {conectado ? 'Conectado' : qrBase64 ? 'Lendo QR Code' : 'Não verificado'}
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <button type="button" className="btn btn-xs btn-primary" disabled={busy} onClick={() => void handleGerarQr()}>
          <QrCode size={12} /> Gerar QR Code WhatsApp
        </button>
        <button type="button" className="btn btn-xs" disabled={busy} onClick={() => void handleVerificar()}>
          <RefreshCw size={12} /> Verificar Conexão
        </button>
        <button type="button" className="btn btn-xs btn-danger" disabled={busy} onClick={() => void handleResetar()}>
          <Trash2 size={12} /> Resetar Sessão
        </button>
      </div>

      {statusMsg && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{statusMsg}</div>}

      {qrBase64 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, paddingTop: 4 }}>
          <img
            src={qrBase64.startsWith('data:') ? qrBase64 : `data:image/png;base64,${qrBase64}`}
            alt="QR Code WhatsApp Master"
            style={{ width: 180, height: 180, borderRadius: 8, background: '#fff', padding: 6 }}
          />
          <span style={{ fontSize: 11, color: '#cbd5e1' }}>
            Abra o WhatsApp → Aparelhos conectados → Conectar aparelho
          </span>
        </div>
      )}
    </div>
  );
}
