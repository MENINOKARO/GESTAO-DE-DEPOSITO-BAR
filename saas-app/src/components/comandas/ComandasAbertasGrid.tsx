import {
  ClipboardList,
  Eraser,
  Plus,
  RefreshCw,
  UserPlus
} from 'lucide-react';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import type { ComandasState } from '../../hooks/useComandas';

export function ComandasAbertasGrid({ cm }: { cm: ComandasState }) {
  const {
    clientes,
    onAtualizar,
    clienteNovo,
    setClienteNovo,
    mesaNova,
    setMesaNova,
    mesasUnidade,
    setModalConfigMesasAberto,
    mapaMesasOcupadas,
    setModalClienteAberto,
    busy,
    setComandaEncerradaVisualizar,
    abertas,
    encerradas,
    qtdQuitadasOuVazias,
    obterSaldoComanda,
    obterPagamentosComanda,
    handleAbrir,
    abrirDetalhes,
    acionarEncerramentoCard,
    handleArquivarLote
  } = cm;

  return (
    <>
      {/* BARRA SUPERIOR DAS COMANDAS */}
      <div className="panel-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ClipboardList size={18} color="#38bdf8" />
              <span>Comandas Balcão em Aberto ({abertas.length})</span>
            </h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Toque em qualquer card para ver os produtos consumidos, lançar novos itens, estornar ou receber.
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {mesasUnidade.length > 0 ? (
              <select
                className="field-select"
                style={{ width: 175 }}
                value={mesaNova}
                onChange={(e) => setMesaNova(e.target.value)}
                title="Selecionar mesa livre (opcional)"
              >
                <option value="">🪑 Mesa (Balcão / Livre)</option>
                {mesasUnidade.map((m) => {
                  const ocupada = mapaMesasOcupadas.get(m.toLowerCase());
                  return (
                    <option key={m} value={m} disabled={Boolean(ocupada)}>
                      {ocupada ? `🟡 ${m} (Ocupada: ${ocupada.cliente})` : `🟢 ${m} (Livre)`}
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                className="field-input"
                style={{ width: 155 }}
                placeholder="Mesa (opcional)..."
                value={mesaNova}
                onChange={(e) => setMesaNova(e.target.value)}
              />
            )}

            <input
              list="listaClientesComanda"
              className="field-input"
              style={{ width: 195 }}
              placeholder="Nome do Cliente..."
              value={clienteNovo}
              onChange={(e) => setClienteNovo(e.target.value)}
            />
            <datalist id="listaClientesComanda">
              {clientes.map((c) => (
                <option key={c.id} value={c.nome} />
              ))}
            </datalist>

            <button
              type="button"
              className="btn"
              onClick={() => setModalConfigMesasAberto(true)}
              title="Cadastrar e gerenciar mesas da unidade"
            >
              🪑 Mesas ({mesasUnidade.length})
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => setModalClienteAberto(true)}
            >
              <UserPlus size={15} color="#38bdf8" /> Cadastrar Cliente
            </button>

            <button type="button" className="btn btn-primary" onClick={() => void handleAbrir()} disabled={busy}>
              <Plus size={15} /> Nova Comanda
            </button>

            {qtdQuitadasOuVazias > 0 && (
              <button
                type="button"
                className="btn"
                style={{ borderColor: '#f59e0b', color: '#fbbf24', background: 'rgba(245, 158, 11, 0.14)' }}
                onClick={handleArquivarLote}
                disabled={busy}
              >
                <Eraser size={14} /> Arquivar Quitadas / Vazias ({qtdQuitadasOuVazias})
              </button>
            )}

            <button type="button" className="btn" onClick={() => void onAtualizar()} disabled={busy}>
              <RefreshCw size={14} /> Atualizar Comandas
            </button>
          </div>
        </div>
      </div>

      {/* GRID DE CARDS DE COMANDAS ABERTAS (FIEL AO LEGADO) */}
      {abertas.length === 0 ? (
        <div className="panel-card" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
          <h4 style={{ fontSize: 16, marginBottom: 6, color: '#f8fafc' }}>
            Nenhuma comanda aberta no balcão no momento!
          </h4>
          <p style={{ fontSize: 13 }}>
            Abra uma comanda acima ou envie um carrinho pelo botão "ABRIR COMANDA" no PDV Balcão.
          </p>
        </div>
      ) : (
        <div className="comandas-grid">
          {abertas.map((c) => {
            const totalConsumido = Number(c.total) || 0;
            const totalPago = Number(c.pago) || 0;
            const saldoDevedor = obterSaldoComanda(c);
            const temItens = c.itens.length > 0;
            const isQuitada = totalConsumido > 0 && saldoDevedor <= 0.009;
            const isZerada = saldoDevedor <= 0.009 || totalConsumido <= 0;

            return (
              <div
                key={c.id}
                className="comanda-card"
                onClick={() => abrirDetalhes(c)}
                title={`Clique para gerenciar Comanda #${c.pedido}`}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ color: '#fbbf24', fontSize: 14 }}>🧾 Comanda #{c.pedido}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {isZerada && (
                        <span className={isQuitada ? 'badge badge-ok' : 'badge'}>
                          {isQuitada ? '✅ QUITADA' : 'SEM DÉBITOS'}
                        </span>
                      )}
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {formatarDataHoraBr(c.data_abertura)}
                      </span>
                    </div>
                  </div>

                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                    📋 Toque no card para ver itens &amp; gerenciar
                  </div>

                  <div style={{ fontWeight: 700, fontSize: 14.5, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {c.mesa && (
                      <span className="badge badge-purple" style={{ fontSize: 11 }}>
                        🪑 {c.mesa}
                      </span>
                    )}
                    <span>👤 {c.cliente}</span>
                  </div>

                  <div
                    style={{
                      marginTop: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      maxHeight: 130,
                      overflowY: 'auto'
                    }}
                  >
                    {temItens ? (
                      c.itens.map((it) => (
                        <div
                          key={it.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 12,
                            color: '#cbd5e1',
                            paddingBottom: 3,
                            borderBottom: '1px solid rgba(148, 163, 184, 0.08)'
                          }}
                        >
                          <span>
                            • <strong>{it.quantidade}x</strong> {it.produto_nome}
                          </span>
                          <span style={{ color: '#34d399', fontWeight: 700 }}>
                            {formatarMoeda(it.subtotal)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Nenhum item discriminado
                      </div>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-subtle)'
                  }}
                >
                  <div>
                    {(totalPago > 0 || isZerada) && totalConsumido > 0 && (
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        Consumido: {formatarMoeda(totalConsumido)} | Pago: {formatarMoeda(totalPago)}
                        {obterPagamentosComanda(c).length > 0 && (
                          <div style={{ color: '#38bdf8', marginTop: 2 }}>
                            {obterPagamentosComanda(c)
                              .map((pg) => `${pg.forma_pagamento}: ${formatarMoeda(pg.valor)}`)
                              .join(' • ')}
                          </div>
                        )}
                      </div>
                    )}
                    <strong style={{ fontSize: 16, color: isZerada ? '#34d399' : totalPago > 0 ? '#fbbf24' : '#34d399' }}>
                      {isZerada
                        ? 'Saldo: R$ 0,00'
                        : totalPago > 0
                        ? `Restante: ${formatarMoeda(saldoDevedor)}`
                        : formatarMoeda(saldoDevedor)}
                    </strong>
                  </div>

                  <button
                    type="button"
                    className={`btn ${isZerada ? 'btn-success' : 'btn-primary'}`}
                    style={{ padding: '7px 12px', fontSize: 12 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      acionarEncerramentoCard(c);
                    }}
                  >
                    {isZerada ? '✅ Encerrar' : '💳 Fechar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {encerradas.length > 0 && (
        <div className="panel-card">
          <h4 style={{ marginBottom: 10, fontSize: 13.5, color: 'var(--text-muted)' }}>
            Últimas Comandas Encerradas ({encerradas.length})
          </h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {encerradas.slice(0, 8).map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => setComandaEncerradaVisualizar(cmd)}
                title="Clique para visualizar os itens desta comanda"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  padding: '7px 12px',
                  borderRadius: 10,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-main)',
                  cursor: 'pointer'
                }}
              >
                <span>
                  {cmd.pedido} — {cmd.cliente}
                </span>
                <span className="badge badge-ok">{formatarMoeda(cmd.total)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

    </>
  );
}
