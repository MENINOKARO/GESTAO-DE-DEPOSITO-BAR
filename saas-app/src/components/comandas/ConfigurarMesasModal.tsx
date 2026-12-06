import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { ComandasState } from '../../hooks/useComandas';

/**
 * Modal simples para cadastro das mesas/localizações da unidade (opcional para restaurantes/bares).
 */
export function ConfigurarMesasModal({ cm }: { cm: ComandasState }) {
  const {
    busy,
    mesasUnidade,
    modalConfigMesasAberto,
    setModalConfigMesasAberto,
    handleSalvarMesasUnidade
  } = cm;

  const [listaLocal, setListaLocal] = useState<string[]>([]);
  const [novaMesa, setNovaMesa] = useState('');
  const [qtdGerar, setQtdGerar] = useState('10');

  useEffect(() => {
    if (modalConfigMesasAberto) {
      setListaLocal(mesasUnidade);
      setNovaMesa('');
    }
  }, [modalConfigMesasAberto, mesasUnidade]);

  if (!modalConfigMesasAberto) return null;

  function adicionarUma() {
    const limpa = novaMesa.trim();
    if (!limpa) return;
    if (!listaLocal.some((m) => m.toLowerCase() === limpa.toLowerCase())) {
      setListaLocal((prev) => [...prev, limpa]);
    }
    setNovaMesa('');
  }

  function gerarNumeradas() {
    const total = Math.min(100, Math.max(1, parseInt(qtdGerar, 10) || 10));
    const geradas: string[] = [];
    for (let i = 1; i <= total; i++) {
      geradas.push(`Mesa ${String(i).padStart(2, '0')}`);
    }
    setListaLocal((prev) => {
      const mapa = new Set(prev.map((x) => x.toLowerCase()));
      const merged = [...prev];
      for (const m of geradas) {
        if (!mapa.has(m.toLowerCase())) {
          merged.push(m);
          mapa.add(m.toLowerCase());
        }
      }
      return merged;
    });
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 120 }} onClick={() => setModalConfigMesasAberto(false)}>
      <div
        className="panel-card"
        style={{ maxWidth: 520, width: '100%', maxHeight: '88vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ fontSize: 17 }}>🪑 Configurar Mesas da Unidade</h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Opcional: cadastre suas mesas para selecionar na abertura ou troca de mesa mantendo o cliente intacto.
            </p>
          </div>
          <button type="button" className="btn btn-xs" onClick={() => setModalConfigMesasAberto(false)}>
            <X size={15} />
          </button>
        </div>

        {/* Gerador rápido 01..N */}
        <div
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            flexWrap: 'wrap',
            background: 'rgba(15, 23, 42, 0.72)',
            padding: 10,
            borderRadius: 10,
            border: '1px solid var(--border-subtle)',
            marginBottom: 10
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Gerar rápido até Mesa:</span>
          <input
            type="number"
            min={1}
            max={100}
            className="field-input"
            style={{ width: 76 }}
            value={qtdGerar}
            onChange={(e) => setQtdGerar(e.target.value)}
          />
          <button type="button" className="btn btn-xs" onClick={gerarNumeradas} disabled={busy}>
            Gerar Mesas 01–{String(Math.min(100, Math.max(1, parseInt(qtdGerar, 10) || 10))).padStart(2, '0')}
          </button>
        </div>

        {/* Adicionar personalizada */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            className="field-input"
            style={{ flex: 1 }}
            placeholder="Ex: Varanda 01, Deck, Balcão..."
            value={novaMesa}
            onChange={(e) => setNovaMesa(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                adicionarUma();
              }
            }}
          />
          <button type="button" className="btn btn-primary" onClick={adicionarUma} disabled={busy || !novaMesa.trim()}>
            <Plus size={14} /> Adicionar
          </button>
        </div>

        {/* Lista de mesas cadastradas */}
        {listaLocal.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 18, fontSize: 12.5, color: 'var(--text-muted)' }}>
            Nenhuma mesa cadastrada ainda. Use o gerador acima ou adicione manualmente.
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {listaLocal.map((m) => (
              <span
                key={m}
                className="badge badge-purple"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', fontSize: 12 }}
              >
                <span>🪑 {m}</span>
                <button
                  type="button"
                  onClick={() => setListaLocal((prev) => prev.filter((x) => x !== m))}
                  style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                  title={`Remover ${m}`}
                >
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={() => setModalConfigMesasAberto(false)} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-success"
            disabled={busy}
            onClick={() => {
              void handleSalvarMesasUnidade(listaLocal).then((ok) => {
                if (ok) setModalConfigMesasAberto(false);
              });
            }}
          >
            Salvar Mesas ({listaLocal.length})
          </button>
        </div>
      </div>
    </div>
  );
}
