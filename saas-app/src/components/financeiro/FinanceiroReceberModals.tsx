import {
  Clock,
  RefreshCw,
  X
} from 'lucide-react';
import {
  cancelarContaPagar,
  converterFormaPagamentoCaixa
} from '../../services/dataRepository';
import {
  formatarMoeda
} from '../../utils/formatters';
import {
  FORMAS_RECEBIMENTO,
  modalOverlayStyle
} from '../../hooks/useFinanceiro';
import type {
  FormaPagamento
} from '../../types/domain';
import type { FinanceiroState } from '../../hooks/useFinanceiro';

export function FinanceiroReceberModals({ f }: { f: FinanceiroState }) {
  const {
    sessao,
    onNotify,
    onAtualizar,
    busy,
    setBusy,
    isDono,
    movConverter,
    setMovConverter,
    novaFormaConverter,
    setNovaFormaConverter,
    contaCancelarModal,
    setContaCancelarModal,
    motivoCancelamento,
    setMotivoCancelamento,
    contaReceberModal,
    setContaReceberModal,
    valorRecebimentoInput,
    setValorRecebimentoInput,
    formaRecebimento,
    setFormaRecebimento,
    resumoModalFiado,
    restanteAposReceber,
    handleConfirmarReceberFiado
  } = f;

  return (
    <>
      {/* ================= MODAL RECEBER FIADO ================= */}
      {contaReceberModal && resumoModalFiado && (
        <div style={modalOverlayStyle}>
          <div className="panel-card" style={{ maxWidth: 460, width: '100%', borderColor: 'var(--border-accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={18} color="#34d399" />
                <span>Receber Fiado / Amortizar</span>
              </h3>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => setContaReceberModal(null)}
              >
                <X size={15} />
              </button>
            </div>

            <form style={{ display: 'flex', flexDirection: 'column', gap: 14 }} onSubmit={handleConfirmarReceberFiado}>
              <div
                style={{
                  background: 'rgba(30, 41, 59, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 12
                }}
              >
                <div style={{ fontWeight: 700, color: '#f8fafc' }}>{contaReceberModal.cliente}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Ref: {contaReceberModal.id} •{' '}
                  {contaReceberModal.comanda_origem || contaReceberModal.descricao || 'Venda Fiado'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
                  <div style={{ background: 'rgba(15,23,42,0.7)', borderRadius: 8, padding: 8 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Total Original</div>
                    <div style={{ fontWeight: 700, color: '#f8fafc' }}>
                      {formatarMoeda(resumoModalFiado.totalOriginal)}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(15,23,42,0.7)', borderRadius: 8, padding: 8 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Saldo Devedor Atual</div>
                    <div style={{ fontWeight: 800, color: '#f87171' }}>
                      {formatarMoeda(resumoModalFiado.saldoDevedor)}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="field-label">Valor Recebido (R$)</label>
                  <button
                    type="button"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#34d399',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textDecoration: 'underline'
                    }}
                    onClick={() =>
                      setValorRecebimentoInput(resumoModalFiado.saldoDevedor.toFixed(2))
                    }
                  >
                    Quitar Total ({formatarMoeda(resumoModalFiado.saldoDevedor)})
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={resumoModalFiado.saldoDevedor}
                  required
                  className="field-input"
                  style={{ fontSize: 18, fontWeight: 800 }}
                  value={valorRecebimentoInput}
                  onChange={(e) => setValorRecebimentoInput(e.target.value)}
                />
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                  Saldo restante após recebimento:{' '}
                  <strong style={{ color: restanteAposReceber <= 0.009 ? '#34d399' : '#fbbf24' }}>
                    {formatarMoeda(restanteAposReceber)}
                  </strong>
                  {restanteAposReceber <= 0.009 ? ' (Quitação Total)' : ' (Pagamento Parcial)'}
                </div>
              </div>

              <div>
                <label className="field-label">Forma de Recebimento</label>
                <select
                  className="field-select"
                  value={formaRecebimento}
                  onChange={(e) => setFormaRecebimento(e.target.value as FormaPagamento)}
                >
                  {FORMAS_RECEBIMENTO.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setContaReceberModal(null)}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={busy} className="btn btn-success">
                  {busy ? 'Registrando...' : '💵 Confirmar Recebimento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ================= MODAL CONVERTER FORMA DE PAGAMENTO (EXCLUSIVO DONO) ================= */}
      {movConverter && isDono && (
        <div style={modalOverlayStyle}>
          <div className="panel-card" style={{ maxWidth: 460, width: '100%', borderColor: '#f59e0b' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                <RefreshCw size={17} color="#fbbf24" />
                <span>Converter Forma de Pagamento</span>
              </h3>
              <button type="button" className="btn btn-xs" onClick={() => setMovConverter(null)}>
                <X size={15} />
              </button>
            </div>

            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div><strong>Lançamento:</strong> {movConverter.descricao}</div>
              <div><strong>Valor:</strong> <span style={{ color: '#34d399', fontWeight: 700 }}>{formatarMoeda(movConverter.valor)}</span></div>
              <div><strong>Forma Atual:</strong> {movConverter.forma_pagamento}</div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label className="field-label">Nova Forma de Pagamento</label>
              <select
                className="field-select"
                value={novaFormaConverter}
                onChange={(e) => setNovaFormaConverter(e.target.value as Exclude<FormaPagamento, 'Outro'>)}
              >
                <option value="PIX">⚡ PIX</option>
                <option value="Dinheiro">💵 Dinheiro</option>
                <option value="Cartão Débito">💳 Cartão Débito</option>
                <option value="Cartão Crédito">💳 Cartão Crédito</option>
                <option value="Fiado">🧾 Fiado (Move para Contas a Receber)</option>
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setMovConverter(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-success"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await converterFormaPagamentoCaixa(sessao, movConverter, novaFormaConverter);
                    if (res.ok) {
                      setMovConverter(null);
                      onNotify(res.msg, 'success');
                      await onAtualizar();
                    } else {
                      onNotify(res.msg, 'error');
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Convertendo...' : '✅ Confirmar Conversão'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ================= MODAL CANCELAR CONTA A PAGAR ================= */}
      {contaCancelarModal && (
        <div style={modalOverlayStyle}>
          <div className="panel-card" style={{ maxWidth: 480, width: '100%', borderColor: 'rgba(239,68,68,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>🚫 Cancelar Conta a Pagar</span>
              </h3>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => setContaCancelarModal(null)}
              >
                <X size={15} />
              </button>
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.28)',
                marginBottom: 12,
                fontSize: 12.5
              }}
            >
              <div><strong>Conta:</strong> {contaCancelarModal.id} — {contaCancelarModal.descricao}</div>
              <div><strong>Fornecedor:</strong> {contaCancelarModal.fornecedor || '-'}</div>
              <div><strong>Valor:</strong> {formatarMoeda(contaCancelarModal.valor)}</div>
              <div style={{ marginTop: 6, color: '#fca5a5', fontSize: 12 }}>
                A conta continuará visível no histórico e no Extrato do Caixa como <strong>CANCELADA</strong>, mas <strong>não será contabilizada</strong> nos saldos e relatórios.
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!motivoCancelamento.trim()) {
                  onNotify('Informe a explicação obrigatória do cancelamento.', 'warning');
                  return;
                }
                setBusy(true);
                try {
                  const res = await cancelarContaPagar(sessao, contaCancelarModal, motivoCancelamento);
                  onNotify(res.msg, res.ok ? 'success' : 'error');
                  if (res.ok) {
                    setContaCancelarModal(null);
                    setMotivoCancelamento('');
                    await onAtualizar();
                  }
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div style={{ marginBottom: 14 }}>
                <label className="field-label">Explicação / Motivo do Cancelamento *</label>
                <textarea
                  className="field-input"
                  rows={3}
                  required
                  placeholder="Ex.: Compra não foi entregue pelo fornecedor / pedido cancelado"
                  value={motivoCancelamento}
                  onChange={(e) => setMotivoCancelamento(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setContaCancelarModal(null)}>
                  Voltar
                </button>
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={busy || !motivoCancelamento.trim()}
                >
                  {busy ? 'Cancelando...' : '🚫 Confirmar Cancelamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
