import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bike, Calculator, ClipboardList, Clock, Cloud, ExternalLink, FileCheck2,
  FileSpreadsheet, HardDriveDownload, History, Layers,
  Package, PackagePlus, RefreshCw, Settings, ShieldCheck, ShoppingBag,
  ShoppingCart, UserPlus, Wallet
} from 'lucide-react';
import type { CategoriaRelatorio, FiltroRelatorio, PainelSnapshot, SessaoAtiva, StatusSync } from '../types/domain';
import {
  calcularPreviaConferenciaCaixa, calcularPreviaFechamentoFiscal, gerarRelatorioFiltrado,
  contaPagarEhComissao, contaPagarEstaCancelada, registrarConferenciaCaixa, registrarFechamentoFiscal
} from '../services/dataRepository';
import { formatarMoeda } from '../utils/formatters';

export interface CentralOperacionalTabProps {
  sessao: SessaoAtiva;
  snapshot: PainelSnapshot;
  podeVerGestao: boolean;
  statusSync: StatusSync;
  abrirFiscalAoEntrar: boolean;
  onLimparAbrirFiscal: () => void;
  abrirConfAoEntrar?: boolean;
  onLimparAbrirConf?: () => void;
  onIrAba: (aba: string) => void;
  onAbrirCompra?: () => void;
  onRecalcularEstoque: () => Promise<void>;
  onGerarPacoteRelatorios: () => void;
  onFazerBackupLocal: () => Promise<void>;
  onSincronizarDrive: () => Promise<void>;
  onNotify: (texto: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
  onAtualizar: () => Promise<void>;
}

export type PresetRelatorio =
  | 'ESTE_MES'
  | 'MES_ANTERIOR'
  | 'HOJE'
  | '7_DIAS'
  | 'PERSONALIZADO'
  | 'TUDO';

export interface CardPainel {
  id: string;
  titulo: string;
  subtitulo: string;
  keywords: string;
  danger?: boolean;
  icone: ReactNode;
  onClick: () => void;
}

function obterMesAtualYm(): string {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}

function obterMesAnteriorYm(): string {
  const agora = new Date();
  const dt = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function obterHojeYmd(): string {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(
    agora.getDate()
  ).padStart(2, '0')}`;
}


export function useCentralOperacional({
  sessao, snapshot, podeVerGestao, statusSync, abrirFiscalAoEntrar, onLimparAbrirFiscal,
  abrirConfAoEntrar, onLimparAbrirConf, onIrAba, onAbrirCompra, onRecalcularEstoque,
  onGerarPacoteRelatorios, onFazerBackupLocal, onSincronizarDrive, onNotify, onAtualizar
}: CentralOperacionalTabProps) {
  const previaConf = useMemo(() => calcularPreviaConferenciaCaixa(snapshot), [snapshot]);
  const previaFiscal = useMemo(
    () => calcularPreviaFechamentoFiscal(snapshot, sessao.usuario.nome),
    [snapshot, sessao.usuario.nome]
  );

  const isGestor =
    sessao.usuario.perfil === 'DONO' ||
    sessao.usuario.perfil === 'GERENTE' ||
    sessao.usuario.perfil === 'ADMIN';
  const isVendedor = String(sessao.usuario.perfil || '').toUpperCase() === 'VENDEDOR';
  const [modalComissoesVendedor, setModalComissoesVendedor] = useState(false);

  const minhasComissoes = useMemo(() => {
    if (!isVendedor) return { pendentes: [], pagas: [], totalPendente: 0 };
    const nomeNorm = String(sessao.usuario.nome || '').trim().toLowerCase();
    const userNorm = String(sessao.usuario.username || '').trim().toLowerCase();
    const doVendedor = (snapshot.contasPagar || []).filter((c) => {
      if (!contaPagarEhComissao(c) || contaPagarEstaCancelada(c)) return false;
      const fornLimpo = String(c.fornecedor || '')
        .replace(/^Vend\.\s*/i, '')
        .trim()
        .toLowerCase();
      return (nomeNorm && fornLimpo === nomeNorm) || (userNorm && fornLimpo === userNorm);
    });
    const pendentes = doVendedor.filter((c) => c.status !== 'PAGO');
    const pagas = doVendedor.filter((c) => c.status === 'PAGO');
    const totalPendente = pendentes.reduce((acc, c) => acc + (Number(c.valor) || 0), 0);
    return { pendentes, pagas, totalPendente };
  }, [isVendedor, sessao.usuario.nome, sessao.usuario.username, snapshot.contasPagar]);

  const gestoresDisponiveis = useMemo(
    () =>
      (snapshot.usuarios || []).filter(
        (u) =>
          u.ativo !== false &&
          (u.perfil === 'DONO' || u.perfil === 'GERENTE' || u.perfil === 'ADMIN')
      ),
    [snapshot.usuarios]
  );

  // Busca no Painel Inteligente
  const [buscaPi, setBuscaPi] = useState('');
  const [busy, setBusy] = useState(false);

  // Modais
  const [modalClienteAberto, setModalClienteAberto] = useState(false);
  const [modalConfAberto, setModalConfAberto] = useState(false);
  const [modalFiscalAberto, setModalFiscalAberto] = useState(false);
  const [modalRelatoriosAberto, setModalRelatoriosAberto] = useState(false);

  // States Conferência de Caixa
  const [modoBaseConf, setModoBaseConf] = useState<'DINHEIRO_GAVETA' | 'GERAL'>('DINHEIRO_GAVETA');
  const [saldoContado, setSaldoContado] = useState(previaConf.saldoDinheiroGaveta.toFixed(2));
  const [gestorDestinatario, setGestorDestinatario] = useState('');
  const [autoAprovarConf, setAutoAprovarConf] = useState(isGestor);
  const [obsConf, setObsConf] = useState('');

  // States Modal Central de Relatórios
  const hojeYmd = useMemo(obterHojeYmd, []);
  const mesAtualYm = useMemo(obterMesAtualYm, []);
  const mesAnteriorYm = useMemo(obterMesAnteriorYm, []);
  const [catRelatorio, setCatRelatorio] = useState<CategoriaRelatorio>('Financeiro');
  const [presetRel, setPresetRel] = useState<PresetRelatorio>('ESTE_MES');
  const [dataIniRel, setDataIniRel] = useState(`${mesAtualYm}-01`);
  const [dataFimRel, setDataFimRel] = useState(hojeYmd);

  // Auto-abrir Modal Fiscal quando clicado pelo Banner da Visão Geral
  useEffect(() => {
    if (abrirFiscalAoEntrar && podeVerGestao) {
      setModalFiscalAberto(true);
      onLimparAbrirFiscal();
    }
  }, [abrirFiscalAoEntrar, podeVerGestao, onLimparAbrirFiscal]);

  // Auto-abrir Modal Conferência de Caixa quando clicado pelo Financeiro
  useEffect(() => {
    if (abrirConfAoEntrar) {
      abrirModalConferencia();
      onLimparAbrirConf?.();
    }
  }, [abrirConfAoEntrar, onLimparAbrirConf]);

  // Definir gestor destinatário padrão
  useEffect(() => {
    if (!gestorDestinatario && gestoresDisponiveis.length > 0) {
      const proprio = gestoresDisponiveis.find((g) => g.id === sessao.usuario.id);
      setGestorDestinatario((proprio || gestoresDisponiveis[0]).nome);
    }
  }, [gestoresDisponiveis, gestorDestinatario, sessao.usuario.id]);

  const driveUrlEfetiva = snapshot.configsExtras.driveUrl || statusSync.drivePastaUrl || '';

  const filtroRelatorio = useMemo<FiltroRelatorio>(() => {
    if (presetRel === 'ESTE_MES') {
      return {
        categoria: catRelatorio,
        modo: 'MES',
        mesReferencia: mesAtualYm,
        dataInicio: `${mesAtualYm}-01`,
        dataFim: hojeYmd,
        periodoRapido: 'MES_ATUAL'
      };
    }
    if (presetRel === 'MES_ANTERIOR') {
      return {
        categoria: catRelatorio,
        modo: 'MES',
        mesReferencia: mesAnteriorYm,
        dataInicio: `${mesAnteriorYm}-01`,
        dataFim: hojeYmd,
        periodoRapido: '30_DIAS'
      };
    }
    if (presetRel === 'HOJE') {
      return {
        categoria: catRelatorio,
        modo: 'PERIODO',
        mesReferencia: mesAtualYm,
        dataInicio: hojeYmd,
        dataFim: hojeYmd,
        periodoRapido: 'HOJE'
      };
    }
    if (presetRel === '7_DIAS') {
      return {
        categoria: catRelatorio,
        modo: 'PERIODO',
        mesReferencia: mesAtualYm,
        dataInicio: `${mesAtualYm}-01`,
        dataFim: hojeYmd,
        periodoRapido: '7_DIAS'
      };
    }
    if (presetRel === 'TUDO') {
      return {
        categoria: catRelatorio,
        modo: 'DATA_A_DATA',
        mesReferencia: mesAtualYm,
        dataInicio: '2000-01-01',
        dataFim: '2099-12-31',
        periodoRapido: '30_DIAS'
      };
    }
    return {
      categoria: catRelatorio,
      modo: 'DATA_A_DATA',
      mesReferencia: mesAtualYm,
      dataInicio: dataIniRel || `${mesAtualYm}-01`,
      dataFim: dataFimRel || hojeYmd,
      periodoRapido: '30_DIAS'
    };
  }, [catRelatorio, presetRel, mesAtualYm, mesAnteriorYm, hojeYmd, dataIniRel, dataFimRel]);

  const relatorioGerado = useMemo(
    () => gerarRelatorioFiltrado(snapshot, filtroRelatorio),
    [snapshot, filtroRelatorio]
  );

  function abrirModalConferencia() {
    setModoBaseConf('DINHEIRO_GAVETA');
    setSaldoContado(previaConf.saldoDinheiroGaveta.toFixed(2));
    setAutoAprovarConf(isGestor);
    setModalConfAberto(true);
  }

  function alternarModoBaseConf(novoModo: 'DINHEIRO_GAVETA' | 'GERAL') {
    setModoBaseConf(novoModo);
    setSaldoContado(
      (novoModo === 'DINHEIRO_GAVETA' ? previaConf.saldoDinheiroGaveta : previaConf.saldoSistema).toFixed(2)
    );
  }

  function ajustarValorContado(delta: number) {
    const atual = parseFloat(saldoContado) || 0;
    setSaldoContado(Math.max(0, atual + delta).toFixed(2));
  }

  async function handleConfirmarConferencia() {
    const valorNum = parseFloat(saldoContado);
    if (!Number.isFinite(valorNum) || valorNum < 0) {
      onNotify('Informe um valor contado válido.', 'warning');
      return;
    }

    const tags: string[] = [];
    if (gestorDestinatario) tags.push(`Gestor: ${gestorDestinatario}`);
    if (isGestor) tags.push(`Auto-Aprovado: ${autoAprovarConf ? 'SIM' : 'NÃO'}`);
    const obsComMetadados = [tags.join(' | '), obsConf.trim()].filter(Boolean).join(' — ');

    setBusy(true);
    try {
      const res = await registrarConferenciaCaixa(
        sessao,
        valorNum,
        previaConf,
        obsComMetadados,
        snapshot.empresa,
        modoBaseConf
      );
      if (res.ok) {
        setObsConf('');
        setModalConfAberto(false);
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmarFiscal() {
    setBusy(true);
    try {
      const res = await registrarFechamentoFiscal(sessao, previaFiscal, snapshot.empresa);
      if (res.ok) {
        setModalFiscalAberto(false);
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  function abrirModalRelatorio(cat: CategoriaRelatorio) {
    setCatRelatorio(cat);
    setModalRelatoriosAberto(true);
  }

  async function executarAcaoComBusy(fn: () => Promise<void> | void) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  function handleAbrirDrive() {
    if (driveUrlEfetiva) {
      window.open(driveUrlEfetiva, '_blank', 'noopener,noreferrer');
    } else {
      onNotify(
        'URL do Google Drive ainda não configurada. Acesse Configurações para informar a DRIVE_URL.',
        'warning'
      );
    }
  }

  // ==================== SEÇÕES DO PAINEL INTELIGENTE ====================
  const secoes = useMemo(() => {
    const lista: Array<{ id: string; titulo: string; cards: CardPainel[] }> = [
      {
        id: 'acoes',
        titulo: '⚡ Ações Rápidas',
        cards: [
          {
            id: 'novo-cliente',
            titulo: '+ Novo Cliente',
            subtitulo: 'Cadastro rápido para vendas e fiado',
            keywords: 'cliente cadastro fiado consumidor',
            icone: <UserPlus size={20} color="#c4b5fd" />,
            onClick: () => setModalClienteAberto(true)
          },
          ...(isVendedor
            ? []
            : [
                {
                  id: 'novo-produto',
                  titulo: '+ Novo Produto',
                  subtitulo: 'Acessar catálogo, preços e estoque',
                  keywords: 'produto cadastrar item estoque catalogo',
                  icone: <PackagePlus size={20} color="#34d399" />,
                  onClick: () => onIrAba('estoque')
                },
                {
                  id: 'registrar-compra',
                  titulo: 'Compras',
                  subtitulo: 'Registrar entrada de mercadoria e NF',
                  keywords: 'compras entrada mercadoria fornecedor nota fiscal',
                  icone: <ShoppingBag size={20} color="#38bdf8" />,
                  onClick: () => (onAbrirCompra ? onAbrirCompra() : onIrAba('estoque'))
                }
              ]),
          {
            id: 'ir-pdv',
            titulo: 'PDV / Nova Venda',
            subtitulo: 'Abrir frente de caixa rápido (F2)',
            keywords: 'pdv venda caixa balcao',
            icone: <ShoppingCart size={20} color="#38bdf8" />,
            onClick: () => onIrAba('pdv')
          },
          {
            id: 'ir-comandas',
            titulo: 'Comandas Balcão',
            subtitulo: 'Gerenciar mesas e contas abertas',
            keywords: 'comanda mesa balcao conta',
            icone: <ClipboardList size={20} color="#fbbf24" />,
            onClick: () => onIrAba('comandas')
          },
          {
            id: 'ir-delivery',
            titulo: 'Delivery',
            subtitulo: 'Pedidos em rota e entregas',
            keywords: 'delivery entrega moto rota pedido',
            icone: <Bike size={20} color="#f472b6" />,
            onClick: () => onIrAba('delivery')
          }
        ]
      },
      {
        id: 'controle',
        titulo: '🛅 Controle & Auditoria',
        cards: [
          ...(isVendedor
            ? [
                {
                  id: 'minhas-comissoes',
                  titulo: 'Minhas Comissões a Receber',
                  subtitulo: `${minhasComissoes.pendentes.length} pendente(s) • ${formatarMoeda(
                    minhasComissoes.totalPendente
                  )}`,
                  keywords: 'comissao comissoes vendedor receber 10%',
                  icone: <Wallet size={20} color="#34d399" />,
                  onClick: () => setModalComissoesVendedor(true)
                }
              ]
            : []),
          {
            id: 'conferencia-caixa',
            titulo: 'Conferência de Caixa',
            subtitulo: `Saldo sistema hoje: ${formatarMoeda(previaConf.saldoSistema)}`,
            keywords: 'conferencia caixa gaveta turno operador fechar',
            icone: <Calculator size={20} color="#38bdf8" />,
            onClick: abrirModalConferencia
          },
          ...(podeVerGestao
            ? [
                {
                  id: 'fechamento-fiscal',
                  titulo: 'Fechamento Fiscal do Mês',
                  subtitulo: `Competência ${previaFiscal.periodoReferencia} • Saldo ${formatarMoeda(
                    previaFiscal.saldo
                  )}`,
                  keywords: 'fechamento fiscal mes competencia consolidar',
                  danger: true,
                  icone: <FileCheck2 size={20} color="#f87171" />,
                  onClick: () => setModalFiscalAberto(true)
                },
                {
                  id: 'auditoria-logs',
                  titulo: 'Auditoria & Logs',
                  subtitulo: `${snapshot.logs.length} registros recentes de atividade`,
                  keywords: 'auditoria logs historico acoes sistema',
                  icone: <History size={20} color="#c4b5fd" />,
                  onClick: () => {
                    document
                      .getElementById('secaoLogsAuditoria')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }
                }
              ]
            : [])
        ]
      }
    ];

    if (podeVerGestao) {
      lista.push(
        {
          id: 'estoque-fin',
          titulo: '📦 Estoque Financeiro & Produtos',
          cards: [
            {
              id: 'recalcular-estoque',
              titulo: 'Recalcular Valores Estoque',
              subtitulo: 'Atualizar totais, margens e capital investido',
              keywords: 'recalcular estoque valores custo venda',
              icone: <RefreshCw size={20} color="#34d399" />,
              onClick: () => void executarAcaoComBusy(onRecalcularEstoque)
            },
            {
              id: 'gestao-estoque',
              titulo: 'Gestão de Estoque & Margens',
              subtitulo: `${snapshot.produtos.length} itens • ${snapshot.kpis.produtosBaixoEstoque} críticos`,
              keywords: 'estoque produtos margem lucro preco',
              icone: <Package size={20} color="#fbbf24" />,
              onClick: () => onIrAba('estoque')
            },
            {
              id: 'validades-estoque',
              titulo: 'Validades de Produtos',
              subtitulo: (() => {
                const comVal = snapshot.produtos.filter((p) => Boolean(p.data_validade));
                const vencendo = comVal.filter((p) => {
                  const ms = new Date(`${p.data_validade}T12:00:00`).getTime();
                  return !Number.isNaN(ms) && Math.ceil((ms - Date.now()) / 86400000) <= 15;
                }).length;
                return `${comVal.length} com validade • ${vencendo} vencendo/vencidos`;
              })(),
              keywords: 'validade vencimento lote produtos estoque',
              icone: <Clock size={20} color="#f87171" />,
              onClick: () => onIrAba('estoque')
            }
          ]
        },
        {
          id: 'relatorios',
          titulo: '📚 Relatórios Gerenciais',
          cards: [
            {
              id: 'rel-financeiro',
              titulo: 'Relatório Financeiro',
              subtitulo: 'Entradas, saídas e apuração por período',
              keywords: 'relatorio financeiro caixa faturamento pdf',
              icone: <FileSpreadsheet size={20} color="#34d399" />,
              onClick: () => abrirModalRelatorio('Financeiro')
            },
            {
              id: 'rel-estoque',
              titulo: 'Relatório de Estoque',
              subtitulo: 'Inventário, custo médio e preços',
              keywords: 'relatorio estoque inventario produtos pdf',
              icone: <Package size={20} color="#38bdf8" />,
              onClick: () => abrirModalRelatorio('Estoque')
            },
            {
              id: 'rel-compras',
              titulo: 'Relatório de Compras',
              subtitulo: 'Contas a pagar e compras de fornecedores',
              keywords: 'relatorio compras pagar fornecedores pdf',
              icone: <ShoppingCart size={20} color="#fbbf24" />,
              onClick: () => abrirModalRelatorio('Compras')
            },
            {
              id: 'rel-auditoria',
              titulo: 'Relatório Auditoria & Logs',
              subtitulo: 'Trilha completa de conferências e eventos',
              keywords: 'relatorio auditoria logs seguranca pdf',
              icone: <ShieldCheck size={20} color="#c4b5fd" />,
              onClick: () => abrirModalRelatorio('Auditoria_Logs')
            },
            {
              id: 'rel-pacote',
              titulo: 'Pacote Completo (4 PDFs)',
              subtitulo: 'Baixar todos os 4 relatórios gerenciais',
              keywords: 'pacote completo 4 pdfs baixar tudo',
              icone: <Layers size={20} color="#f472b6" />,
              onClick: () => void executarAcaoComBusy(onGerarPacoteRelatorios)
            }
          ]
        },
        {
          id: 'sistema',
          titulo: '🖥️ Sistema',
          cards: [
            {
              id: 'backup-local',
              titulo: 'Backup JSON no PC',
              subtitulo: statusSync.pastaLocalConectada
                ? `Pasta conectada: ${statusSync.pastaLocalNome}`
                : 'Conecte uma pasta local em Configurações',
              keywords: 'backup json pc local exportar',
              icone: <HardDriveDownload size={20} color="#38bdf8" />,
              onClick: () => void executarAcaoComBusy(onFazerBackupLocal)
            },
            {
              id: 'sync-drive',
              titulo: 'Atualizar Planilha Espelho',
              subtitulo: statusSync.driveConectado
                ? 'Sincronizar espelho no Google Drive'
                : 'Conecte o Google Drive em Configurações',
              keywords: 'planilha espelho drive sincronizar atualizar',
              icone: <Cloud size={20} color="#34d399" />,
              onClick: () => void executarAcaoComBusy(onSincronizarDrive)
            },
            {
              id: 'abrir-drive',
              titulo: 'Abrir Pasta no Google Drive',
              subtitulo: driveUrlEfetiva
                ? 'Abrir diretório oficial na nuvem'
                : 'Configure a DRIVE_URL em Configurações',
              keywords: 'google drive pasta link abrir nuvem',
              icone: <ExternalLink size={20} color="#fbbf24" />,
              onClick: handleAbrirDrive
            },
            {
              id: 'ir-config',
              titulo: 'Configurações do Sistema',
              subtitulo: 'Empresa, PIX BCB, Telegram, Refresh e Rede',
              keywords: 'configuracoes pix bcb telegram drive refresh empresa',
              icone: <Settings size={20} color="#c4b5fd" />,
              onClick: () => onIrAba('config')
            }
          ]
        }
      );
    }

    return lista;
  }, [
    podeVerGestao,
    previaConf.saldoSistema,
    previaFiscal.periodoReferencia,
    previaFiscal.saldo,
    snapshot.logs.length,
    snapshot.produtos.length,
    snapshot.kpis.produtosBaixoEstoque,
    statusSync.pastaLocalConectada,
    statusSync.pastaLocalNome,
    statusSync.driveConectado,
    driveUrlEfetiva
  ]);

  const termoBusca = buscaPi.trim().toLowerCase();
  const secoesFiltradas = useMemo(() => {
    if (!termoBusca) return secoes;
    return secoes
      .map((s) => ({
        ...s,
        cards: s.cards.filter(
          (c) =>
            c.titulo.toLowerCase().includes(termoBusca) ||
            c.subtitulo.toLowerCase().includes(termoBusca) ||
            c.keywords.toLowerCase().includes(termoBusca) ||
            s.titulo.toLowerCase().includes(termoBusca)
        )
      }))
      .filter((s) => s.cards.length > 0);
  }, [secoes, termoBusca]);

  const baseEsperadaConf =
    modoBaseConf === 'DINHEIRO_GAVETA' ? previaConf.saldoDinheiroGaveta : previaConf.saldoSistema;
  const diferenca = (parseFloat(saldoContado) || 0) - baseEsperadaConf;
  const difSemDivergencia = Math.abs(diferenca) < 0.01;
  const difSobra = !difSemDivergencia && diferenca > 0;

  return {
    sessao, snapshot, podeVerGestao, statusSync, onIrAba, onAbrirCompra, onRecalcularEstoque, onGerarPacoteRelatorios, onFazerBackupLocal, onSincronizarDrive, onNotify, onAtualizar, previaConf, previaFiscal, isVendedor, modalComissoesVendedor, setModalComissoesVendedor, minhasComissoes, gestoresDisponiveis, buscaPi, setBuscaPi, busy, setBusy, modalClienteAberto, setModalClienteAberto, modalConfAberto, setModalConfAberto, modalFiscalAberto, setModalFiscalAberto, modalRelatoriosAberto, setModalRelatoriosAberto, modoBaseConf, saldoContado, setSaldoContado, gestorDestinatario, setGestorDestinatario, autoAprovarConf, setAutoAprovarConf, obsConf, setObsConf, hojeYmd, mesAtualYm, mesAnteriorYm, catRelatorio, setCatRelatorio, presetRel, setPresetRel, dataIniRel, setDataIniRel, dataFimRel, setDataFimRel, driveUrlEfetiva, filtroRelatorio, relatorioGerado, abrirModalConferencia, alternarModoBaseConf, ajustarValorContado, handleConfirmarConferencia, handleConfirmarFiscal, abrirModalRelatorio, executarAcaoComBusy, handleAbrirDrive, secoes, secoesFiltradas, diferenca, difSemDivergencia, baseEsperadaConf, difSobra, isGestor
  };
}
export type CentralOperacionalState = ReturnType<typeof useCentralOperacional>;
