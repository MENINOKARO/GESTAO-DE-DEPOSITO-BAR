import {
  CheckCircle2,
  DollarSign,
  Printer,
  X
} from 'lucide-react';
import {
  formatarDataHoraBr,
  formatarMoeda
} from '../../utils/formatters';
import { imprimirPreviaContaComanda } from '../../services/thermalPrintService';
import {
  NumberStepper
} from '../NumberStepper';
import {
  PixPaymentBox
} from '../PixPaymentBox';
import {
  DescontoDinheiroBox
} from '../common/DescontoDinheiroBox';
import {
  BOTOES_PGTO
} from '../../hooks/useComandas';
import type { ComandasState } from '../../hooks/useComandas';

export function FechamentoDivisaoModal({ cm }: { cm: ComandasState }) {
  const {
    sessao,
    empresa,
    onNotify,
    busy,
    setComandaFecharId,
    valorPagar,
    setValorPagar,
    formaFechar,
    setFormaFechar,
    valorRecebidoDinheiro,
    setValorRecebidoDinheiro,
    obsOutroFechar,
    setObsOutroFechar,
    cobrarTaxa10,
    setCobrarTaxa10,
    taxaServicoInput,
    setTaxaServicoInput,
    descontoDinheiroInput,
    setDescontoDinheiroInput,
    limiteDescontoDinheiro,
    descontoInfoComanda,
    podeAplicarDescontoComanda,
    jaTeveDescontoComanda,
    obterPagamentosComanda,
    handleExecutarPagamentoComanda,
    comandaFechar,
    saldoModalFechar,
    valModalFecharNum,
    recebidoDinNum,
    valParcialEfetivo,
    restanteAposModal,
    taxaServicoNum,
    totalACobrarComTaxa,
    trocoModal,
    isParcialValido
  } = cm;

  return (
    <>
      {/* MODAL PAGAMENTO & FECHAMENTO DA COMANDA */}
      {comandaFechar && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 520, width: '100%', maxHeight: '92vh', overflowY: 'auto', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10, marginBottom: 12 }}>
              <h3 style={{ fontSize: 17 }}>
                💳 Pagamento da Comanda #{comandaFechar.pedido}
              </h3>
              <button type="button" className="btn btn-xs" onClick={() => setComandaFecharId(null)}>
                <X size={15} />
              </button>
            </div>

            <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 12 }}>
              <div className="kpi-card" style={{ padding: 10, textAlign: 'center' }}>
                <div className="kpi-label">Total Comanda</div>
                <strong>{formatarMoeda(comandaFechar.total)}</strong>
              </div>
              <div className="kpi-card" style={{ padding: 10, textAlign: 'center' }}>
                <div className="kpi-label">Já Pago</div>
                <strong style={{ color: '#38bdf8' }}>{formatarMoeda(comandaFechar.pago)}</strong>
              </div>
              <div className="kpi-card" style={{ padding: 10, textAlign: 'center', borderColor: '#10b981' }}>
                <div className="kpi-label">Saldo Devedor</div>
                <strong style={{ color: '#34d399' }}>{formatarMoeda(saldoModalFechar)}</strong>
              </div>
            </div>

            <div style={{ fontSize: 12.5, marginBottom: 12, color: 'var(--text-muted)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {comandaFechar.mesa && (
                <span>
                  Mesa: <strong style={{ color: '#c4b5fd' }}>🪑 {comandaFechar.mesa}</strong>
                </span>
              )}
              <span>
                Cliente: <strong style={{ color: '#f8fafc' }}>{comandaFechar.cliente}</strong>
              </span>
            </div>

            {obterPagamentosComanda(comandaFechar).length > 0 && (
              <div
                style={{
                  marginBottom: 12,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  padding: '8px 12px'
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', marginBottom: 6, textTransform: 'uppercase' }}>
                  💵 Histórico de Pagamentos Desta Comanda ({obterPagamentosComanda(comandaFechar).length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {obterPagamentosComanda(comandaFechar).map((pg) => (
                    <div
                      key={pg.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 11.5
                      }}
                    >
                      <span>
                        <span className="badge badge-purple" style={{ marginRight: 6 }}>
                          {pg.forma_pagamento || 'Dinheiro'}
                        </span>
                        <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                          {formatarDataHoraBr(pg.data_hora)}
                        </span>
                      </span>
                      <strong style={{ color: '#34d399' }}>{formatarMoeda(pg.valor)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ background: 'rgba(15, 23, 42, 0.8)', padding: 12, borderRadius: 10, border: '1px solid var(--border-subtle)', marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="field-label" style={{ marginBottom: 0 }}>
                  Valor a Pagar Agora (R$)
                </label>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => setValorPagar(saldoModalFechar.toFixed(2))}
                >
                  Quitar Saldo Todo
                </button>
              </div>
              <NumberStepper
                step={0.5}
                min={0.01}
                decimals={2}
                clearZeroOnFocus
                value={valorPagar}
                onChange={(next) => {
                  setValorPagar(next);
                  if (cobrarTaxa10) {
                    const n = parseFloat(next.replace(',', '.')) || 0;
                    setTaxaServicoInput((n * 0.1).toFixed(2));
                  }
                }}
                inputStyle={{ fontSize: 18, fontWeight: 800, textAlign: 'center', color: '#34d399' }}
              />
              <div style={{ fontSize: 11.5, marginTop: 6, textAlign: 'center' }}>
                {valModalFecharNum <= 0 ? (
                  <span style={{ color: '#f87171' }}>Digite um valor válido maior que zero.</span>
                ) : isParcialValido ? (
                  <span style={{ color: '#38bdf8' }}>
                    💸 Pagamento parcial de <strong>{formatarMoeda(valParcialEfetivo)}</strong>: restará um saldo de{' '}
                    <strong>{formatarMoeda(restanteAposModal)}</strong>
                  </span>
                ) : (
                  <span style={{ color: '#34d399' }}>
                    ✅ Este valor quita integralmente a comanda! (Altere o valor acima ou o valor entregue para pagamento parcial)
                  </span>
                )}
              </div>
            </div>

            <div style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 150px',
                  gap: 10,
                  alignItems: 'center',
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: taxaServicoNum > 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(15, 23, 42, 0.65)',
                  border: `1px solid ${taxaServicoNum > 0 ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-subtle)'}`
                }}
              >
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={cobrarTaxa10}
                    onChange={(e) => {
                      const marcado = e.target.checked;
                      setCobrarTaxa10(marcado);
                      const base = isParcialValido ? valParcialEfetivo : valModalFecharNum;
                      setTaxaServicoInput(marcado ? (base * 0.1).toFixed(2) : '0.00');
                    }}
                  />
                  <span>Acrescentar 10% ({sessao.usuario.nome})</span>
                </label>
                <div>
                  <span style={{ display: 'block', fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>
                    Taxa / Gorjeta (R$)
                  </span>
                  <NumberStepper
                    step={0.5}
                    min={0}
                    decimals={2}
                    clearZeroOnFocus
                    placeholder="0,00"
                    value={taxaServicoInput}
                    onChange={(next) => {
                      setTaxaServicoInput(next);
                      const n = parseFloat(next.replace(',', '.')) || 0;
                      if (n <= 0 && cobrarTaxa10) setCobrarTaxa10(false);
                    }}
                  />
                </div>
              </div>

              {(taxaServicoNum > 0 || descontoInfoComanda.descontoValor > 0) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)' }}>
                  <div>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: '#a7f3d0', display: 'block' }}>
                      Total Líquido a Pagar Agora:
                    </span>
                    {descontoInfoComanda.descontoValor > 0 && (
                      <span style={{ fontSize: 11, color: '#fde68a' }}>
                        Desconto ({descontoInfoComanda.descontoPctAplicado}%): -{formatarMoeda(descontoInfoComanda.descontoValor)}
                      </span>
                    )}
                  </div>
                  <strong style={{ fontSize: 20, color: '#34d399' }}>
                    {formatarMoeda(totalACobrarComTaxa)}
                  </strong>
                </div>
              )}
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="field-label">Forma de Pagamento</label>
              <div className="payment-grid">
                {BOTOES_PGTO.map((b) => (
                  <button
                    key={b.forma}
                    type="button"
                    className={`pay-btn ${formaFechar === b.forma ? 'active' : ''}`}
                    onClick={() => {
                      setFormaFechar(b.forma);
                      if (b.forma !== 'Dinheiro') setDescontoDinheiroInput('');
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {formaFechar === 'PIX' && totalACobrarComTaxa > 0 && (
              <div style={{ marginBottom: 12 }}>
                <PixPaymentBox
                  chavePix={empresa.chave_pix}
                  donoNome={empresa.dono_nome}
                  nomeRecebedor={empresa.nome}
                  cidade={empresa.cidade}
                  valor={totalACobrarComTaxa}
                  txid={`COM${comandaFechar.pedido.replace(/[^a-zA-Z0-9]/g, '')}`}
                  mostrarQrPorPadrao
                  onNotify={onNotify}
                />
              </div>
            )}

            {formaFechar === 'Outro' && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid #f59e0b',
                  marginBottom: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: '#fbbf24' }}>
                  ⚠️ Atenção: Uso da opção &quot;Outro&quot; exige justificativa
                </div>
                <div style={{ fontSize: 11.5, color: '#fde68a' }}>
                  O Dono será notificado no Telegram e apenas ele poderá converter este pagamento para outra forma depois.
                </div>
                <input
                  type="text"
                  className="field-input"
                  placeholder="Informe o motivo / meio utilizado (Ex: Vale, TED, Permuta...) *"
                  value={obsOutroFechar}
                  onChange={(e) => setObsOutroFechar(e.target.value)}
                />
              </div>
            )}

            {formaFechar === 'Dinheiro' && (
              <>
                {podeAplicarDescontoComanda ? (
                  <div style={{ marginBottom: 10 }}>
                    <DescontoDinheiroBox
                      formaPagamento={formaFechar}
                      subtotalBruto={saldoModalFechar}
                      descontoInput={descontoDinheiroInput}
                      onDescontoInputChange={setDescontoDinheiroInput}
                      limiteMaximoPct={limiteDescontoDinheiro}
                      descontoValor={descontoInfoComanda.descontoValor}
                      limitadoPeloTeto={descontoInfoComanda.limitadoPeloTeto}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--text-muted)',
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.55)',
                      border: '1px solid var(--border-subtle)',
                      marginBottom: 10
                    }}
                  >
                    {jaTeveDescontoComanda
                      ? '🏷️ Desconto já utilizado nesta comanda (máximo 1x por comanda).'
                      : '🏷️ Desconto em dinheiro disponível apenas na quitação integral da comanda (não aplicável em pagamento parcial).'}
                  </div>
                )}
                <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  marginBottom: 12
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>💵 Valor Entregue:</span>
                <div style={{ width: 155 }}>
                  <NumberStepper
                    step={0.5}
                    min={0}
                    decimals={2}
                    clearZeroOnFocus
                    placeholder="R$ 0,00"
                    value={valorRecebidoDinheiro}
                    onChange={setValorRecebidoDinheiro}
                  />
                </div>
                {recebidoDinNum > 0 && recebidoDinNum < totalACobrarComTaxa - 0.009 ? (
                  <span style={{ marginLeft: 'auto', fontWeight: 700, color: '#38bdf8', fontSize: 12.5 }}>
                    💸 Abater {formatarMoeda(recebidoDinNum)} (Resta: {formatarMoeda(saldoModalFechar - recebidoDinNum)})
                  </span>
                ) : (
                  <span style={{ marginLeft: 'auto', fontWeight: 700, color: '#34d399', fontSize: 13 }}>
                    Troco: {formatarMoeda(trocoModal)}
                  </span>
                )}
              </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  const taxa10Efetiva =
                    taxaServicoNum > 0
                      ? taxaServicoNum
                      : Number((saldoModalFechar * 0.1).toFixed(2));
                  const descontoEfetivo = podeAplicarDescontoComanda ? descontoInfoComanda.descontoValor : 0;
                  const totalPrevia = Number(
                    Math.max(0, saldoModalFechar - descontoEfetivo + taxa10Efetiva).toFixed(2)
                  );
                  imprimirPreviaContaComanda(
                    {
                      pedido: comandaFechar.pedido,
                      cliente: comandaFechar.cliente,
                      mesa: comandaFechar.mesa,
                      itens: comandaFechar.itens,
                      totalConsumo: comandaFechar.total,
                      jaPago: comandaFechar.pago,
                      saldoDevedor: saldoModalFechar,
                      taxaServico10: taxa10Efetiva,
                      descontoValor: descontoEfetivo,
                      totalPagar: totalPrevia,
                      vendedorNome: sessao.usuario.nome
                    },
                    empresa
                  );
                  onNotify(`Prévia da conta #${comandaFechar.pedido} enviada para impressão!`, 'info');
                }}
                title="Imprimir extrato de conferência com consumo e taxa de serviço (10%)"
              >
                <Printer size={14} /> Imprimir Prévia da Conta (10%)
              </button>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginLeft: 'auto' }}>
                <button type="button" className="btn" onClick={() => setComandaFecharId(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !isParcialValido}
                  onClick={() => void handleExecutarPagamentoComanda(false)}
                >
                  <DollarSign size={14} /> Registrar Pagamento Parcial
                  {isParcialValido ? ` (${formatarMoeda(valParcialEfetivo)})` : ''}
                </button>
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={busy || valModalFecharNum <= 0}
                  onClick={() => void handleExecutarPagamentoComanda(true)}
                >
                  <CheckCircle2 size={14} /> Quitar Comanda Integral
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </>
  );
}
