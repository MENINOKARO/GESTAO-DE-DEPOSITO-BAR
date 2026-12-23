import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookUser, ExternalLink, MessageCircle, RefreshCw, Search, Upload, UserPlus, X } from 'lucide-react';
import type { ConfigMasterSaas, SessaoAtiva } from '../../types/domain';
import { obterConfigEvolutionEmpresa } from '../../services/dataRepository';
import {
  gerarLinkWhatsAppComMensagem,
  listarContatosWhatsAppEvolution,
  normalizarTelefoneWhatsAppBr,
  type ContatoWhatsAppEvolution
} from '../../services/whatsappEvolutionService';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  sessao: SessaoAtiva;
  cfgMaster?: Partial<ConfigMasterSaas> | null;
  codigoIndicacao?: string;
  onNotify: (msg: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
}

function gerarMensagemPadraoConvite(codigoIndicacao?: string): string {
  const cod = String(codigoIndicacao || '').trim();
  const base =
    'Olá, {nome}! 👋\n\n' +
    'Estou usando o *MK Gestão de Negócios 360°* para controlar vendas (PDV, Comandas e Delivery automático no WhatsApp), estoque, contas a pagar/receber e caixa em tempo real.\n\n' +
    'Quero te convidar para conhecer o sistema! Acesse: https://meninokaro.com.br/';
  if (cod) {
    return `${base}\n\n🎁 Ao criar sua empresa, informe meu código *Indique e Ganhe*: *${cod}*`;
  }
  return `${base}\n\nSe quiser, posso liberar um teste gratuito para o seu negócio!`;
}

function parseVcardContatos(conteudo: string): ContatoWhatsAppEvolution[] {
  const blocos = String(conteudo || '').split(/BEGIN:VCARD/i);
  const lista: ContatoWhatsAppEvolution[] = [];
  const vistos = new Set<string>();
  for (const bloco of blocos) {
    if (!bloco.trim()) continue;
    const mNome = bloco.match(/^FN[^:]*:(.+)$/im) || bloco.match(/^N[^:]*:([^;\r\n]+)/im);
    const tels = Array.from(bloco.matchAll(/^TEL[^:]*:(.+)$/gim));
    const nome = String(mNome?.[1] || '').trim() || 'Contato';
    for (const t of tels) {
      const num = normalizarTelefoneWhatsAppBr(t[1] || '');
      if (num.length < 10 || vistos.has(num)) continue;
      vistos.add(num);
      lista.push({ id: `vcf-${num}`, nome, numero: num, origem: 'VCARD' });
    }
  }
  return lista;
}

export function ConviteWhatsAppModal({ aberto, onFechar, sessao, cfgMaster, codigoIndicacao, onNotify }: Props) {
  const [contatos, setContatos] = useState<ContatoWhatsAppEvolution[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [statusEvoMsg, setStatusEvoMsg] = useState('');
  const [busca, setBusca] = useState('');
  const [selecionado, setSelecionado] = useState<ContatoWhatsAppEvolution | null>(null);
  const [nomeManual, setNomeManual] = useState('');
  const [foneManual, setFoneManual] = useState('');
  const [mensagem, setMensagem] = useState(() => gerarMensagemPadraoConvite(codigoIndicacao));
  const [evoEmpCfg, setEvoEmpCfg] = useState<{ url: string; instance: string; apiKey: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const empId = sessao.unidadeAtivaId;

  useEffect(() => {
    if (!aberto) return;
    setMensagem(gerarMensagemPadraoConvite(codigoIndicacao));
  }, [aberto, codigoIndicacao]);

  useEffect(() => {
    if (!aberto || (cfgMaster?.evolution_api_url && cfgMaster?.evolution_api_key)) return;
    let ativo = true;
    void obterConfigEvolutionEmpresa(sessao).then((c) => {
      if (ativo && c) setEvoEmpCfg({ url: c.url, instance: c.instance, apiKey: c.apiKey });
    });
    return () => {
      ativo = false;
    };
  }, [aberto, sessao, cfgMaster?.evolution_api_url, cfgMaster?.evolution_api_key]);

  const urlEvo = (
    cfgMaster?.evolution_api_url ||
    evoEmpCfg?.url ||
    localStorage.getItem(`gn360_evo_url_${empId}`) ||
    ''
  ).trim();
  const keyEvo = (
    cfgMaster?.evolution_api_key ||
    evoEmpCfg?.apiKey ||
    localStorage.getItem(`gn360_evo_key_${empId}`) ||
    ''
  ).trim();
  const instEvo = (
    localStorage.getItem(`gn360_evo_inst_${empId}`) ||
    cfgMaster?.evolution_instancia_padrao ||
    evoEmpCfg?.instance ||
    `mk-${empId.slice(-6).toLowerCase()}`
  ).trim();

  const carregarContatosEvolution = useCallback(
    async (silencioso = false) => {
      if (!urlEvo || !keyEvo || !instEvo) {
        const aviso = 'Configure a Evolution API (ou conecte seu WhatsApp) para puxar contatos, ou importe da agenda/.vcf.';
        setStatusEvoMsg(aviso);
        if (!silencioso) onNotify(aviso, 'info');
        return;
      }
      setCarregando(true);
      try {
        const res = await listarContatosWhatsAppEvolution({ url: urlEvo, instance: instEvo, apiKey: keyEvo });
        if (res.ok) {
          setStatusEvoMsg(res.contatos.length === 0 ? res.msg : '');
          setContatos((prev) => {
            const extras = prev.filter((c) => c.origem !== 'EVOLUTION');
            return [...res.contatos, ...extras];
          });
          if (!silencioso) onNotify(res.msg, res.contatos.length > 0 ? 'success' : 'info');
        } else {
          setStatusEvoMsg(res.msg);
          if (!silencioso) onNotify(res.msg, 'warning');
        }
      } finally {
        setCarregando(false);
      }
    },
    [urlEvo, keyEvo, instEvo, onNotify]
  );

  useEffect(() => {
    if (aberto && contatos.length === 0 && urlEvo && keyEvo && instEvo) {
      void carregarContatosEvolution(true);
    }
  }, [aberto, contatos.length, urlEvo, keyEvo, instEvo, carregarContatosEvolution]);

  async function importarAgendaCelular() {
    const nav = navigator as Navigator & {
      contacts?: {
        select: (props: string[], opts?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
      };
    };
    if (!nav.contacts || typeof nav.contacts.select !== 'function') {
      onNotify('Agenda nativa disponível no Chrome Android. No computador, use "Importar .vcf" ou a lista do WhatsApp.', 'info');
      return;
    }
    try {
      const picks = await nav.contacts.select(['name', 'tel'], { multiple: true });
      const novos: ContatoWhatsAppEvolution[] = [];
      for (const p of picks || []) {
        const num = normalizarTelefoneWhatsAppBr(p.tel?.[0] || '');
        if (num.length < 10) continue;
        novos.push({ id: `ag-${num}`, nome: String(p.name?.[0] || '').trim() || `+${num}`, numero: num, origem: 'AGENDA' });
      }
      if (novos.length > 0) {
        setContatos((prev) => [...novos, ...prev.filter((x) => !novos.some((n) => n.numero === x.numero))]);
        setSelecionado(novos[0]);
        onNotify(`${novos.length} contato(s) importado(s) da agenda!`, 'success');
      }
    } catch (err) {
      console.warn('[ConviteWhatsAppModal] agenda celular:', err);
    }
  }

  async function importarArquivoVcf(file: File | null) {
    if (!file) return;
    try {
      const txt = await file.text();
      const novos = parseVcardContatos(txt);
      if (novos.length === 0) {
        onNotify('Nenhum telefone válido encontrado no arquivo .vcf.', 'warning');
        return;
      }
      setContatos((prev) => [...novos, ...prev.filter((x) => !novos.some((n) => n.numero === x.numero))]);
      onNotify(`${novos.length} contato(s) importado(s) do vCard!`, 'success');
    } catch (err) {
      console.warn('[ConviteWhatsAppModal] erro ao ler vcf:', err);
      onNotify('Não foi possível ler o arquivo .vcf.', 'error');
    }
  }

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return contatos.slice(0, 80);
    return contatos
      .filter((c) => c.nome.toLowerCase().includes(q) || c.numero.includes(q.replace(/\D/g, '')))
      .slice(0, 80);
  }, [contatos, busca]);

  if (!aberto) return null;

  const alvoNome = selecionado ? selecionado.nome : nomeManual.trim() || 'tudo bem';
  const alvoNumero = selecionado ? selecionado.numero : foneManual.trim();
  const mensagemFinal = mensagem.replace(/\{nome\}/gi, alvoNome.split(' ')[0] || 'amigo(a)');
  const linkWa = gerarLinkWhatsAppComMensagem(alvoNumero, mensagemFinal);

  return (
    <div className="modal-overlay" style={{ zIndex: 90 }}>
      <div className="panel-card modal-panel-scroll" style={{ maxWidth: 680, width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 8, color: '#34d399' }}>
            <MessageCircle size={18} />
            {codigoIndicacao ? 'Convidar & Indicar pelo WhatsApp' : 'Convidar Contato pelo WhatsApp'}
          </h3>
          <button type="button" className="btn btn-xs" onClick={onFechar} aria-label="Fechar">
            <X size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button type="button" className="btn btn-xs btn-primary" onClick={() => void carregarContatosEvolution()} disabled={carregando}>
            <RefreshCw size={12} /> {carregando ? 'Carregando WhatsApp...' : 'Puxar Contatos do WhatsApp'}
          </button>
          <button type="button" className="btn btn-xs" onClick={() => void importarAgendaCelular()}>
            <BookUser size={12} /> Agenda do Celular
          </button>
          <button type="button" className="btn btn-xs" onClick={() => fileRef.current?.click()}>
            <Upload size={12} /> Importar .vcf
          </button>
          <input ref={fileRef} type="file" accept=".vcf,text/vcard" style={{ display: 'none' }} onChange={(e) => void importarArquivoVcf(e.target.files?.[0] || null)} />
        </div>

        {statusEvoMsg && (
          <div style={{ fontSize: 12, color: '#fde68a', background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.35)', borderRadius: 8, padding: '6px 10px' }}>
            {statusEvoMsg}
          </div>
        )}

        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }} />
          <input className="field-input" style={{ paddingLeft: 32 }} placeholder="Buscar contato por nome ou número..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>

        <div style={{ maxHeight: 175, overflowY: 'auto', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8, padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {filtrados.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: 10, textAlign: 'center' }}>
              Nenhum contato carregado ainda. Clique em <strong>Puxar Contatos do WhatsApp</strong>, importe da agenda ou digite abaixo.
            </div>
          ) : (
            filtrados.map((c) => {
              const ativo = selecionado?.numero === c.numero;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelecionado(c)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: ativo ? '1px solid #34d399' : '1px solid transparent',
                    background: ativo ? 'rgba(16,185,129,0.16)' : 'rgba(15,23,42,0.45)',
                    color: 'var(--text-main)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: 12
                  }}
                >
                  <span><strong>{c.nome}</strong></span>
                  <span style={{ color: 'var(--text-muted)' }}>+{c.numero}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="form-grid-2">
          <div>
            <label className="field-label">Ou digitar Nome</label>
            <input
              className="field-input"
              placeholder="Ex.: Carlos"
              value={selecionado ? selecionado.nome : nomeManual}
              onChange={(e) => {
                setSelecionado(null);
                setNomeManual(e.target.value);
              }}
            />
          </div>
          <div>
            <label className="field-label">WhatsApp (com DDD) *</label>
            <input
              className="field-input"
              placeholder="(71) 99999-9999"
              value={selecionado ? selecionado.numero : foneManual}
              onChange={(e) => {
                setSelecionado(null);
                setFoneManual(e.target.value);
              }}
            />
          </div>
        </div>

        <div>
          <label className="field-label">Mensagem Pronta (use {'{nome}'} para personalizar)</label>
          <textarea className="field-input" rows={5} style={{ resize: 'vertical', fontSize: 12 }} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
        </div>

        <div className="modal-actions-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={onFechar}>Fechar</button>
          <button
            type="button"
            className="btn btn-sm btn-success"
            disabled={!linkWa}
            onClick={() => {
              if (!linkWa) {
                onNotify('Selecione um contato ou informe um número de WhatsApp válido.', 'warning');
                return;
              }
              window.open(linkWa, '_blank', 'noopener,noreferrer');
            }}
          >
            <UserPlus size={14} /> Abrir Conversa no WhatsApp <ExternalLink size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
