import {
  Building2,
  FileDown,
  LogIn,
  MessageCircle,
  Printer,
  Search,
  Send,
  Trash2
} from 'lucide-react';
import {
  atualizarLicencaEmpresaAdmin,
  gerarCodigoIndicacaoEmpresa,
  obterModoCobrancaEmpresa,
  salvarConfigMasterSaasAdmin
} from '../../services/dataRepository';
import { baixarPdfRelatorio } from '../../services/pdfReportService';
import { imprimirRelatorioTermico } from '../../services/thermalPrintService';
import type { ConfigMasterSaas } from '../../types/domain';
import {
  formatarDataBr,
  formatarMoeda
} from '../../utils/formatters';
import type {
  PlanoSaas,
  StatusAssinatura
} from '../../types/domain';
import type { AdminMasterState } from '../../hooks/useAdminMaster';

export function EmpresasLicencasTable({ m }: { m: AdminMasterState }) {
  const {
    sessao,
    onNotify,
    subAba,
    setSubAba,
    busy,
    setBusy,
    dados,
    buscaEmp,
    setBuscaEmp,
    filtroStatus,
    setFiltroStatus,
    setEmpEditando,
    setEditPlano,
    setEditStatus,
    setEditValidoAte,
    setModalNovaEmp,
    cfgMaster,
    setCfgMaster,
    creditosIndicacao,
    contagemIndicacoes,
    carregar,
    empresasVencendo,
    empresasFiltradas,
    handleRenovarRapido,
    handleExcluirEmpresa,
    abrirWhatsAppEmpresa,
    conversarTelegramEmpresa,
    enviarLembreteTelegramEmpresa,
    gerarRelatorioMasterSnapshot,
    handleAlternarBloqueioEmp,
    handleIniciarSuporte
  } = m;

  return (
    <>
      {subAba === 'licencas' && (
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 10,
              background: 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 12.5
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontWeight: 700, color: '#34d399' }}>
                💳 Modalidade de Assinatura Ativa:{' '}
                {(cfgMaster.modo_cobranca || 'POR_MOVIMENTACAO') === 'POR_MOVIMENTACAO'
                  ? 'Por Movimentação Mensal (Sistema Completo)'
                  : 'Fixo por Plano (Start / Pro / Enterprise)'}
              </div>
              {(cfgMaster.modo_cobranca || 'POR_MOVIMENTACAO') === 'POR_MOVIMENTACAO' ? (
                <div style={{ color: '#cbd5e1', fontSize: 12 }}>
                  Faixa 1 (até {formatarMoeda(cfgMaster.faixa1_limite ?? 15000)}):{' '}
                  <strong>{formatarMoeda(cfgMaster.faixa1_valor ?? 120)}</strong> • Faixa 2 (até{' '}
                  {formatarMoeda(cfgMaster.faixa2_limite ?? 40000)}):{' '}
                  <strong>{formatarMoeda(cfgMaster.faixa2_valor ?? 200)}</strong> • Faixa 3 (acima):{' '}
                  <strong>{formatarMoeda(cfgMaster.faixa3_valor ?? 300)}</strong> •{' '}
                  <span style={{ color: '#d8b4fe' }}>🎁 Indique e Ganhe (+1 mês grátis acumulativo)</span>
                </div>
              ) : (
                <div style={{ color: '#cbd5e1', fontSize: 12 }}>
                  Start: <strong>{formatarMoeda(cfgMaster.valor_start)}</strong> • Pro:{' '}
                  <strong>{formatarMoeda(cfgMaster.valor_pro)}</strong> • Enterprise:{' '}
                  <strong>{formatarMoeda(cfgMaster.valor_enterprise)}</strong>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-xs btn-success"
                disabled={busy || !(dados?.empresas || []).length}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const mapa = { ...(cfgMaster.modalidades_por_empresa || {}) };
                    for (const e of dados?.empresas || []) {
                      mapa[e.id] = 'POR_MOVIMENTACAO';
                    }
                    const novoCfg: ConfigMasterSaas = {
                      ...cfgMaster,
                      modo_cobranca: 'POR_MOVIMENTACAO',
                      modalidades_por_empresa: mapa
                    };
                    const res = await salvarConfigMasterSaasAdmin(sessao, novoCfg);
                    if (res.ok) setCfgMaster(novoCfg);
                    onNotify(
                      res.ok
                        ? 'Todas as empresas foram migradas para Por Movimentação Mensal!'
                        : res.msg,
                      res.ok ? 'success' : 'error'
                    );
                    if (res.ok) await carregar();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Aplicar Movimentação em Todas
              </button>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => setSubAba('perfil')}
              >
                Editar Modalidade / Valores
              </button>
            </div>
          </div>

          {empresasVencendo.length > 0 && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fcd34d' }}>
                ⏳ Lembrete de Vencimentos ({empresasVencendo.length} empresa(s) vencendo em até 5 dias ou vencidas)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {empresasVencendo.map(({ empresa: ev, dias }) => (
                  <div
                    key={ev.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                      fontSize: 12,
                      padding: '6px 8px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.45)',
                      border: '1px solid rgba(245, 158, 11, 0.22)'
                    }}
                  >
                    <span>
                      <strong>{ev.nome}</strong> ({ev.plano}) —{' '}
                      {dias <= 0 ? (
                        <span style={{ color: '#f87171', fontWeight: 700 }}>Vencida ({formatarDataBr(ev.valido_ate)})</span>
                      ) : (
                        <span style={{ color: '#fbbf24' }}>Vence em {dias} dia(s) ({formatarDataBr(ev.valido_ate)})</span>
                      )}
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-xs btn-success"
                        onClick={() =>
                          void abrirWhatsAppEmpresa(
                            ev,
                            `Olá ${ev.dono_nome || ev.nome}! Lembrete do sistema MK Gestão 360°: sua assinatura (${ev.plano}) ${
                              dias <= 0 ? 'venceu' : `vence em ${dias} dia(s)`
                            } (${formatarDataBr(ev.valido_ate)}). Envie o comprovante pelo painel para evitar bloqueio.`
                          )
                        }
                      >
                        <MessageCircle size={12} /> Avisar WhatsApp
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => void enviarLembreteTelegramEmpresa(ev, dias)}
                      >
                        <Send size={12} /> Avisar Telegram
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {['TODOS', 'ATIVO', 'TRIAL', 'INADIMPLENTE', 'BLOQUEADO'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`btn btn-xs ${filtroStatus === st ? 'btn-primary' : ''}`}
                  onClick={() => setFiltroStatus(st)}
                >
                  {st}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', minWidth: 200 }}>
                <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  className="field-input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Buscar empresa, dono, CNPJ..."
                  value={buscaEmp}
                  onChange={(e) => setBuscaEmp(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => baixarPdfRelatorio(gerarRelatorioMasterSnapshot(), 'MK Gestão 360° Master')}
                title="Baixar Relatório Gerencial em PDF"
              >
                <FileDown size={14} /> PDF
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => imprimirRelatorioTermico(gerarRelatorioMasterSnapshot(), { id: 'MASTER', nome: 'MK Gestão 360° Master' })}
                title="Imprimir Relatório Gerencial na Térmica"
              >
                <Printer size={14} /> Térmica
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setModalNovaEmp(true)}>
                <Building2 size={14} /> + Nova Empresa
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Empresa / Tipo</th>
                  <th>Dono / Contato</th>
                  <th>Plano</th>
                  <th>Status</th>
                  <th>Validade</th>
                  <th style={{ textAlign: 'right' }}>Ações Rápidas</th>
                </tr>
              </thead>
              <tbody>
                {empresasFiltradas.map((emp) => {
                  const st = String(emp.status_assinatura || 'TRIAL').toUpperCase();
                  const bloq = st === 'BLOQUEADO';
                  return (
                    <tr key={emp.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{emp.nome}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {emp.tipo} • <code>{emp.id}</code> • Cód: <code>{gerarCodigoIndicacaoEmpresa(emp.id)}</code>
                          {(contagemIndicacoes[emp.id]?.total || 0) > 0 && (
                            <span
                              style={{ color: '#38bdf8', fontWeight: 700 }}
                              title={`${contagemIndicacoes[emp.id].ativos} ativo(s), ${contagemIndicacoes[emp.id].pendentes} em trial`}
                            >
                              {' '}
                              • 👥 {contagemIndicacoes[emp.id].total} indicado(s)
                            </span>
                          )}
                          {(creditosIndicacao[emp.id] || 0) > 0 && (
                            <span style={{ color: '#c084fc', fontWeight: 700 }}>
                              {' '}
                              • 🎁 {creditosIndicacao[emp.id]} mês grátis
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        <div>{emp.dono_nome || '-'}</div>
                        <div style={{ color: 'var(--text-muted)' }}>{emp.telefone || emp.cnpj || '-'}</div>
                      </td>
                      <td>
                        <select
                          className="field-select"
                          style={{ padding: '4px 8px', fontSize: 12, minWidth: 155 }}
                          value={
                            obterModoCobrancaEmpresa(emp.id, cfgMaster) === 'POR_MOVIMENTACAO'
                              ? 'MOVIMENTACAO'
                              : emp.plano || 'PRO'
                          }
                          disabled={busy}
                          onChange={async (e) => {
                            const escolha = e.target.value;
                            setBusy(true);
                            try {
                              const mapa = { ...(cfgMaster.modalidades_por_empresa || {}) };
                              if (escolha === 'MOVIMENTACAO') {
                                mapa[emp.id] = 'POR_MOVIMENTACAO';
                                const novoCfg: ConfigMasterSaas = {
                                  ...cfgMaster,
                                  modalidades_por_empresa: mapa
                                };
                                const resCfg = await salvarConfigMasterSaasAdmin(sessao, novoCfg);
                                if (resCfg.ok) setCfgMaster(novoCfg);
                                if (emp.plano !== 'PRO') {
                                  await atualizarLicencaEmpresaAdmin(sessao, emp.id, {
                                    plano: 'PRO',
                                    status_assinatura: emp.status_assinatura,
                                    valido_ate: emp.valido_ate
                                  });
                                }
                                onNotify(
                                  resCfg.ok
                                    ? `${emp.nome} definida como Por Movimentação Mensal (Sistema Completo)!`
                                    : resCfg.msg,
                                  resCfg.ok ? 'success' : 'error'
                                );
                                if (resCfg.ok) await carregar();
                              } else {
                                const novoPlano = escolha as PlanoSaas;
                                mapa[emp.id] = 'FIXO_POR_PLANO';
                                const novoCfg: ConfigMasterSaas = {
                                  ...cfgMaster,
                                  modalidades_por_empresa: mapa
                                };
                                const resCfg = await salvarConfigMasterSaasAdmin(sessao, novoCfg);
                                if (resCfg.ok) setCfgMaster(novoCfg);
                                const res = await atualizarLicencaEmpresaAdmin(sessao, emp.id, {
                                  plano: novoPlano,
                                  status_assinatura: emp.status_assinatura,
                                  valido_ate: emp.valido_ate
                                });
                                onNotify(res.msg, res.ok ? 'success' : 'error');
                                if (res.ok) await carregar();
                              }
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <option value="MOVIMENTACAO">POR MOVIMENTAÇÃO</option>
                          <option value="START">START</option>
                          <option value="PRO">PRO</option>
                          <option value="ENTERPRISE">ENTERPRISE</option>
                        </select>
                      </td>
                      <td>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background:
                              st === 'ATIVO'
                                ? 'rgba(16,185,129,0.18)'
                                : st === 'TRIAL'
                                ? 'rgba(56,189,248,0.18)'
                                : 'rgba(239,68,68,0.18)',
                            color: st === 'ATIVO' ? '#34d399' : st === 'TRIAL' ? '#38bdf8' : '#f87171'
                          }}
                        >
                          {st}
                        </span>
                      </td>
                      <td style={{ fontSize: 12.5 }}>
                        {emp.valido_ate ? formatarDataBr(emp.valido_ate) : 'Sem limite'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn-xs" disabled={busy} onClick={() => void handleRenovarRapido(emp, 30)}>
                            +30d
                          </button>
                          <button type="button" className="btn btn-xs" disabled={busy} onClick={() => void handleRenovarRapido(emp, 365)}>
                            +1 Ano
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs btn-primary"
                            onClick={() => {
                              setEmpEditando(emp);
                              setEditPlano(emp.plano || 'PRO');
                              setEditStatus((emp.status_assinatura as StatusAssinatura) || 'ATIVO');
                              setEditValidoAte((emp.valido_ate || '').slice(0, 10));
                            }}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className={`btn btn-xs ${bloq ? 'btn-success' : 'btn-danger'}`}
                            disabled={busy}
                            onClick={() => void handleAlternarBloqueioEmp(emp)}
                          >
                            {bloq ? 'Ativar' : 'Bloquear'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs"
                            title="Conversar com o dono no WhatsApp"
                            onClick={() => void abrirWhatsAppEmpresa(emp)}
                          >
                            <MessageCircle size={12} color="#34d399" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs"
                            title="Conversar com o dono no Telegram"
                            onClick={() => void conversarTelegramEmpresa(emp)}
                          >
                            <Send size={12} color="#38bdf8" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs"
                            disabled={busy}
                            title="Entrar na unidade como Suporte (exige confirmação do Dono)"
                            onClick={() => void handleIniciarSuporte(emp)}
                          >
                            <LogIn size={12} /> Suporte
                          </button>
                          {emp.id !== 'EMP-MATRIZ-DEFAULT' && (
                            <button
                              type="button"
                              className="btn btn-xs btn-danger"
                              disabled={busy}
                              title="Excluir empresa permanentemente"
                              onClick={() => void handleExcluirEmpresa(emp)}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </>
  );
}
