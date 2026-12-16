import { ArrowRight, CheckCircle2, Circle, GraduationCap, X } from 'lucide-react';
import type { PainelSnapshot } from '../types/domain';

export type AbaGuiaInicial = 'config' | 'estoque' | 'clientes' | 'equipe';

interface Props {
  snapshot: PainelSnapshot;
  onIrAba: (aba: AbaGuiaInicial) => void;
  onDispensar: () => void;
}

export function PrimeirosPassosGuia({ snapshot, onIrAba, onDispensar }: Props) {
  const emp = snapshot.empresa;
  const passos: Array<{
    id: string;
    titulo: string;
    descricao: string;
    concluido: boolean;
    aba: AbaGuiaInicial;
    textoBotao: string;
  }> = [
    {
      id: 'empresa',
      titulo: '1. Configurar Empresa & Chave PIX',
      descricao: 'Preencha telefone/WhatsApp, cidade e chave PIX para receber vendas.',
      concluido: Boolean(String(emp.telefone || '').trim() && String(emp.chave_pix || '').trim()),
      aba: 'config',
      textoBotao: 'Ir para Configurações'
    },
    {
      id: 'produtos',
      titulo: '2. Cadastrar Primeiros Produtos',
      descricao: 'Inclua seus itens ou pratos do dia com preço de venda e estoque.',
      concluido: snapshot.produtos.length > 0,
      aba: 'estoque',
      textoBotao: 'Ir para Estoque'
    },
    {
      id: 'clientes',
      titulo: '3. Cadastrar Primeiros Clientes',
      descricao: 'Adicione seus clientes habituais para agilizar PDV, fiado e delivery.',
      concluido: snapshot.clientes.length > 0,
      aba: 'clientes',
      textoBotao: 'Ir para Clientes'
    },
    {
      id: 'equipe',
      titulo: '4. Cadastrar Equipe / Operadores',
      descricao: 'Crie logins separados para caixa, atendentes ou motoboys.',
      concluido: snapshot.usuarios.filter((u) => u.ativo !== false).length > 1,
      aba: 'equipe',
      textoBotao: 'Ir para Equipe'
    },
    {
      id: 'integracoes',
      titulo: '5. Impressora, WhatsApp e Planilha (Opcional)',
      descricao: 'Conecte impressora térmica, bot de pedidos ou Planilha Espelho.',
      concluido: Boolean(
        snapshot.configsExtras.spreadsheetUrl ||
          snapshot.configsExtras.driveUrl ||
          emp.telegram_chat_id ||
          emp.telegram_bot_token
      ),
      aba: 'config',
      textoBotao: 'Abrir Integrações'
    }
  ];

  const concluidos = passos.filter((p) => p.concluido).length;
  const pct = Math.round((concluidos / passos.length) * 100);

  return (
    <div
      className="panel-card no-print"
      style={{
        borderColor: 'rgba(56, 189, 248, 0.4)',
        background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.92))',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        marginBottom: 14
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <GraduationCap size={22} color="#38bdf8" />
          <div>
            <strong style={{ fontSize: 15, color: '#e0f2fe' }}>
              Primeiros Passos no Sistema ({concluidos}/{passos.length} concluídos)
            </strong>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Siga esta ordem rápida para deixar <strong>{emp.nome}</strong> pronto para operar.
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-xs" onClick={onDispensar}>
          <X size={13} /> Ocultar Guia
        </button>
      </div>

      <div style={{ height: 6, borderRadius: 999, background: 'rgba(148,163,184,0.2)', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: '#38bdf8', transition: 'width 0.3s ease' }} />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 10
        }}
      >
        {passos.map((p) => (
          <div
            key={p.id}
            style={{
              padding: 12,
              borderRadius: 10,
              border: p.concluido ? '1px solid rgba(52, 211, 153, 0.45)' : '1px solid rgba(148, 163, 184, 0.2)',
              background: p.concluido ? 'rgba(16, 185, 129, 0.08)' : 'rgba(15, 23, 42, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 8
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              {p.concluido ? (
                <CheckCircle2 size={16} color="#34d399" style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <Circle size={16} color="#94a3b8" style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: p.concluido ? '#6ee7b7' : 'var(--text-main)' }}>
                  {p.titulo}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{p.descricao}</div>
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-xs ${p.concluido ? '' : 'btn-primary'}`}
              onClick={() => onIrAba(p.aba)}
              style={{ alignSelf: 'flex-start' }}
            >
              {p.textoBotao} <ArrowRight size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
