import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bike,
  BrainCircuit,
  ClipboardList,
  Crown,
  DollarSign,
  Eye,
  EyeOff,
  FileText,
  Lock,
  LogOut,
  Package,
  Printer,
  Settings,
  Share2,
  ShoppingCart,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import type {
  ConfigMasterSaas,
  PainelSnapshot,
  SessaoAtiva,
  StatusSync,
  ToastMensagem
} from './types/domain';
import { registrarErroOperacional } from './services/loggerService';
import {
  APP_VERSION_SAAS,
  limparSessaoLocal,
  obterClientesSnapshotParcial,
  obterComandasSnapshotParcial,
  obterConfigMasterSaasPublica,
  obterDeliverySnapshotParcial,
  obterProdutosSnapshotParcial,
  obterSnapshotUnidade,
  obterWebappUrlSyncEmpresa,
  recalcularValoresEstoque,
  recuperarSessaoLocal,
  registrarAcessoSuporteAdmin,
  registrarLogoutOperadorSemConferencia,
  revogarSessaoAtual,
  salvarSessaoLocal,
  verificarSetupInicial
} from './services/dataRepository';
import { isSupabaseConfigured, setSupabaseTenantHeaders } from './services/supabaseClient';
import { dispararSyncPlanilhaImediata } from './services/sheetBridgeService';
import { localFolderService, salvarArquivoNaPastaLocal } from './services/localFolderService';
import {
  getDriveMetaEmpresa,
  isGoogleDriveConectado,
  sincronizarPlanilhaEspelhoLimpa
} from './services/googleDriveMirrorService';
import { baixarPacoteRelatoriosGerenciais } from './services/pdfReportService';
import {
  imprimirViaIframeOculto,
  type PrintPreviewPayload
} from './services/thermalPrintService';
import { formatarMoeda, obterSubpastaMesAtual } from './utils/formatters';
import { LoginScreen } from './components/LoginScreen';
import { Header } from './components/Header';
import { DashboardTab } from './components/DashboardTab';
import { PdvTab } from './components/PdvTab';
import { ComandasTab } from './components/ComandasTab';
import { DeliveryTab } from './components/DeliveryTab';
import { MonitorTab } from './components/MonitorTab';
import { MonitorDeliveryTab } from './components/MonitorDeliveryTab';
import { EquipeTab } from './components/EquipeTab';
import { ClientesTab } from './components/ClientesTab';
import { PagamentoAssinaturaCard } from './components/PagamentoAssinaturaCard';
import { BoasVindasOnboarding } from './components/BoasVindasOnboarding';
import { PrimeirosPassosGuia } from './components/PrimeirosPassosGuia';
import { useAutoRefreshSnapshot } from './hooks/useAutoRefreshSnapshot';
import { useAutoPrintQueue } from './hooks/useAutoPrintQueue';
import { useSessionIdleTimeout } from './hooks/useSessionIdleTimeout';

const EstoqueTab = lazy(() => import('./components/EstoqueTab').then((m) => ({ default: m.EstoqueTab })));
const FinanceiroTab = lazy(() => import('./components/FinanceiroTab').then((m) => ({ default: m.FinanceiroTab })));
const CentralOperacionalTab = lazy(() =>
  import('./components/CentralOperacionalTab').then((m) => ({ default: m.CentralOperacionalTab }))
);
const RelatoriosTab = lazy(() => import('./components/RelatoriosTab').then((m) => ({ default: m.RelatoriosTab })));
const ConfigTab = lazy(() => import('./components/ConfigTab').then((m) => ({ default: m.ConfigTab })));
const AdminMasterTab = lazy(() => import('./components/AdminMasterTab').then((m) => ({ default: m.AdminMasterTab })));

type AbaAtiva =
  | 'pdv'
  | 'comandas'
  | 'delivery'
  | 'monitor'
  | 'monitor_delivery'
  | 'dashboard'
  | 'estoque'
  | 'financeiro'
  | 'clientes'
  | 'equipe'
  | 'motoboys'
  | 'central'
  | 'relatorios'
  | 'config'
  | 'master';

export function App() {
  const [sessao, setSessao] = useState<SessaoAtiva | null>(() => recuperarSessaoLocal());
  const [boasVindasTick, setBoasVindasTick] = useState(0);
  const [guiaInicialTick, setGuiaInicialTick] = useState(0);
  const [setupInfo, setSetupInfo] = useState<{
    precisaSetupDono: boolean;
    empresaId: string;
    nomeEmpresa: string;
  }>({ precisaSetupDono: false, empresaId: '', nomeEmpresa: '' });
  const [snapshot, setSnapshot] = useState<PainelSnapshot | null>(null);
  const [abaAtiva, setAbaAtiva] = useState<AbaAtiva>('pdv');
  const [mostrarMenuModulos, setMostrarMenuModulos] = useState(true);
  const [deliverySecaoInicial, setDeliverySecaoInicial] = useState<'novo' | 'fila' | null>(null);
  const [abrirConfAoEntrar, setAbrirConfAoEntrar] = useState(false);
  const [ocultarValoresKpi, setOcultarValoresKpi] = useState<boolean>(
    () => localStorage.getItem('gn360_ocultar_valores_kpi') === '1'
  );
  const [printPreview, setPrintPreview] = useState<PrintPreviewPayload | null>(null);
  const [financeiroSubAba, setFinanceiroSubAba] = useState<'caixa' | 'pagar' | 'receber' | null>(null);
  const [financeiroNavTick, setFinanceiroNavTick] = useState(0);
  const [abrirFiscalAoEntrar, setAbrirFiscalAoEntrar] = useState(false);
  const [abrirCompraAoEntrar, setAbrirCompraAoEntrar] = useState(false);
  const [configMasterPublica, setConfigMasterPublica] = useState<ConfigMasterSaas | null>(null);
  const [modoSuporteAdmin, setModoSuporteAdmin] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [loginResetTick, setLoginResetTick] = useState(0);
  const [modalSairAberto, setModalSairAberto] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [toasts, setToasts] = useState<ToastMensagem[]>([]);
  const [statusSync, setStatusSync] = useState<StatusSync>({
    bancoConectado: isSupabaseConfigured(),
    modoBanco: isSupabaseConfigured() ? 'SUPABASE' : 'LOCAL',
    pastaLocalConectada: false,
    pastaLocalNome: '',
    driveConectado: isGoogleDriveConectado(),
    drivePastaUrl: '',
    planilhaEspelhoUrl: ''
  });

  const notify = useCallback(
    (texto: string, tipo: ToastMensagem['tipo'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, texto, tipo }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const atualizarStatusSync = useCallback(async (sessaoAlvo?: SessaoAtiva | null) => {
    const pastaSt = await localFolderService.obterStatus();
    const empId = sessaoAlvo?.unidadeAtivaId || '';
    const metaDrive = empId ? getDriveMetaEmpresa(empId) : { rootFolderUrl: '', planilhaUrl: '' };
    const supaOn = isSupabaseConfigured();

    setStatusSync({
      bancoConectado: supaOn,
      modoBanco: sessaoAlvo ? sessaoAlvo.modoBanco : supaOn ? 'SUPABASE' : 'LOCAL',
      pastaLocalConectada: pastaSt.conectado,
      pastaLocalNome: pastaSt.nomePasta,
      driveConectado: isGoogleDriveConectado(),
      drivePastaUrl: metaDrive.rootFolderUrl,
      planilhaEspelhoUrl: metaDrive.planilhaUrl,
      ultimaSincronizacao: new Date().toLocaleTimeString('pt-BR')
    });
  }, []);

  const carregandoRef = useRef(false);

  const carregarDados = useCallback(
    async (sessaoAlvo: SessaoAtiva, silencioso = false) => {
      if (carregandoRef.current && silencioso) return;
      carregandoRef.current = true;
      if (!silencioso) setSincronizando(true);
      try {
        const snap = await obterSnapshotUnidade(sessaoAlvo);
        const meuUsuario = (snap.usuarios || []).find((u) => u.id === sessaoAlvo.usuario.id);
        if (meuUsuario && meuUsuario.ativo === false) {
          limparSessaoLocal();
          setSessao(null);
          setSnapshot(null);
          notify('Seu usuário foi bloqueado pelo administrador.', 'error');
          return;
        }
        setSnapshot(snap);
        void obterConfigMasterSaasPublica(sessaoAlvo)
          .then(setConfigMasterPublica)
          .catch((err) => registrarErroOperacional('App.obterConfigMasterSaasPublica', err, { empresaId: sessaoAlvo.unidadeAtivaId }, 'aviso'));
        await atualizarStatusSync(sessaoAlvo);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao carregar dados da unidade.';
        if (msg === 'SESSAO_EXPIRADA') {
          limparSessaoLocal();
          setSessao(null);
          setSnapshot(null);
          notify('Sessão expirada. Faça login novamente para carregar os dados do Supabase.', 'warning');
          return;
        }
        if (!silencioso) notify(msg, 'error');
      } finally {
        carregandoRef.current = false;
        if (!silencioso) setSincronizando(false);
      }
    },
    [atualizarStatusSync, notify]
  );

  const atualizarFatiaSnapshot = useCallback(
    async (
      sessaoAlvo: SessaoAtiva,
      fatia: 'comandas' | 'delivery' | 'produtos' | 'clientes'
    ) => {
      if (sessaoAlvo.modoBanco !== 'SUPABASE') {
        await carregarDados(sessaoAlvo, true);
        return;
      }
      try {
        if (fatia === 'comandas') {
          const comandas = await obterComandasSnapshotParcial(sessaoAlvo);
          if (comandas) {
            setSnapshot((prev) => (prev ? { ...prev, comandas } : prev));
            return;
          }
        } else if (fatia === 'delivery') {
          const delivery = await obterDeliverySnapshotParcial(sessaoAlvo);
          if (delivery) {
            setSnapshot((prev) => (prev ? { ...prev, delivery } : prev));
            return;
          }
        } else if (fatia === 'produtos') {
          const produtos = await obterProdutosSnapshotParcial(sessaoAlvo);
          if (produtos) {
            setSnapshot((prev) => (prev ? { ...prev, produtos } : prev));
            return;
          }
        } else if (fatia === 'clientes') {
          const clientes = await obterClientesSnapshotParcial(sessaoAlvo);
          if (clientes) {
            setSnapshot((prev) => (prev ? { ...prev, clientes } : prev));
            return;
          }
        }
        await carregarDados(sessaoAlvo, true);
      } catch (err) {
        registrarErroOperacional('App.atualizarFatiaSnapshot', err, { empresaId: sessaoAlvo.unidadeAtivaId, fatia }, 'aviso');
        await carregarDados(sessaoAlvo, true);
      }
    },
    [carregarDados]
  );

  useAutoPrintQueue({
    sessao,
    snapshot,
    onPrintPreview: setPrintPreview
  });

  useEffect(() => {
    if (!sessao) {
      const params = new URLSearchParams(window.location.search);
      const empParam = params.get('empresa_id') || undefined;
      void verificarSetupInicial(empParam).then(setSetupInfo);
    } else {
      void carregarDados(sessao);
    }
  }, [sessao, carregarDados]);

  const handleSessaoExpiradaPorInatividade = useCallback(
    (mensagem: string) => {
      setSessao(null);
      setSnapshot(null);
      setModalSairAberto(false);
      notify(mensagem, 'warning');
    },
    [notify]
  );

  useSessionIdleTimeout({
    sessao,
    onSessaoExpirada: handleSessaoExpiradaPorInatividade
  });

  useAutoRefreshSnapshot({
    sessao,
    snapshot,
    carregarDados,
    atualizarFatiaSnapshot
  });

  // Atalhos globais de teclado fieis ao PainelDeposito360 (F2, F8, Escape)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!sessao) return;
      if (e.key === 'F2') {
        e.preventDefault();
        setAbaAtiva('pdv');
        setTimeout(() => {
          const el = document.getElementById('buscaProdutoPdv') as HTMLInputElement | null;
          el?.focus();
        }, 50);
      } else if (e.key === 'F8' && abaAtiva === 'pdv') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('gn360:finalizar-venda-pdv'));
      } else if (e.key === 'Escape') {
        window.dispatchEvent(new CustomEvent('gn360:escape'));
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sessao, abaAtiva]);

  function handleLoginSucesso(novaSessao: SessaoAtiva) {
    const ehAdminLogado = String(novaSessao.usuario.perfil || '').trim().toUpperCase() === 'ADMIN';
    setSessao(novaSessao);
    setModoSuporteAdmin(false);
    setAbaAtiva(ehAdminLogado ? 'master' : 'pdv');
    notify(`Bem-vindo, ${novaSessao.usuario.nome}!`, 'success');
  }

  useEffect(() => {
    const ehAdminAtivo = String(sessao?.usuario?.perfil || '').trim().toUpperCase() === 'ADMIN';
    if (ehAdminAtivo && !modoSuporteAdmin) {
      setAbaAtiva('master');
    }
  }, [sessao?.usuario?.perfil, modoSuporteAdmin]);

  function handleSolicitarSaida() {
    setModalSairAberto(true);
  }

  async function handleConfirmarSaida() {
    if (!sessao) return;
    setSaindo(true);
    try {
      if (sessao.usuario.perfil === 'VENDEDOR') {
        await registrarLogoutOperadorSemConferencia(sessao, snapshot);
      }
      await revogarSessaoAtual(sessao);
    } finally {
      limparSessaoLocal();
      setSessao(null);
      setSnapshot(null);
      setLoginResetTick((n) => n + 1);
      setModalSairAberto(false);
      setSaindo(false);
    }
  }

  async function handleSincronizarManual() {
    if (!sessao || sincronizando) return;
    setSincronizando(true);
    try {
      const urlBridge = obterWebappUrlSyncEmpresa(sessao);
      let syncPlanilhaOk = true;
      if (urlBridge) {
        syncPlanilhaOk = await dispararSyncPlanilhaImediata(
          urlBridge,
          sessao.unidadeAtivaId,
          'SYNC_SUPABASE_TO_SHEET',
          sessao.token,
          sessao.empresa?.planilha_espelho_id ? { planilha_id: sessao.empresa.planilha_espelho_id } : undefined
        );
      }
      await carregarDados(sessao);
      setStatusSync((prev) => ({
        ...prev,
        ultimaSincronizacao: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      }));
      if (urlBridge && !syncPlanilhaOk) {
        notify('Painel atualizado, mas o Bridge da Planilha Google não respondeu.', 'warning');
      } else {
        notify(
          urlBridge
            ? 'Planilha Google, Supabase e Painel 360° sincronizados!'
            : 'Dados do painel sincronizados!',
          'success'
        );
      }
    } finally {
      setSincronizando(false);
    }
  }

  async function handleRecalcularEstoqueCentral() {
    if (!sessao || !snapshot) return;
    const res = await recalcularValoresEstoque(sessao, snapshot.produtos);
    notify(res.msg, res.ok ? 'success' : 'error');
    if (res.ok) await carregarDados(sessao);
  }

  async function handleGerarPacoteCentral() {
    if (!snapshot) return;
    const qtd = await baixarPacoteRelatoriosGerenciais(snapshot);
    notify(`Pacote completo gerado: ${qtd} relatórios PDF baixados!`, 'success');
  }

  async function handleBackupLocalCentral() {
    if (!snapshot) return;
    const json = JSON.stringify(snapshot, null, 2);
    const nomeArq = `Backup_${snapshot.empresa.nome.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.json`;
    const res = await salvarArquivoNaPastaLocal(
      snapshot.empresa.nome,
      'Backup',
      obterSubpastaMesAtual(),
      nomeArq,
      json
    );
    notify(res.msg, res.ok ? 'success' : 'warning');
  }

  async function handleSincronizarDriveCentral() {
    if (!sessao || !snapshot) return;
    const res = await sincronizarPlanilhaEspelhoLimpa(snapshot.empresa.id, snapshot);
    notify(res.msg, res.ok ? 'success' : 'warning');
    await atualizarStatusSync(sessao);
  }

  function handleTrocarUnidade(novaUnidadeId: string) {
    if (!sessao) return;
    const unidadeObj = sessao.unidades.find((u) => u.id === novaUnidadeId);
    const atualizada: SessaoAtiva = {
      ...sessao,
      unidadeAtivaId: novaUnidadeId
    };
    if (atualizada.modoBanco === 'SUPABASE') {
      setSupabaseTenantHeaders(atualizada.token, novaUnidadeId);
    }
    salvarSessaoLocal(atualizada, true);
    setSessao(atualizada);
    notify(`Painel alternado para: ${unidadeObj ? unidadeObj.nome : novaUnidadeId}`, 'info');
  }

  function handleUnidadesAtualizadas(novas: SessaoAtiva['unidades']) {
    if (!sessao) return;
    const atualizada: SessaoAtiva = { ...sessao, unidades: novas };
    salvarSessaoLocal(atualizada, true);
    setSessao(atualizada);
  }

  if (!sessao) {
    return (
      <>
        <LoginScreen
          key={loginResetTick}
          precisaSetupDono={setupInfo.precisaSetupDono}
          setupEmpresaId={setupInfo.empresaId}
          setupNomeEmpresa={setupInfo.nomeEmpresa}
          onLoginSucesso={handleLoginSucesso}
        />
        <div className="toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.tipo}`}>
              {t.texto}
            </div>
          ))}
        </div>
      </>
    );
  }

  const perfil = String(sessao.usuario.perfil || '').trim().toUpperCase();
  const isOperador = perfil === 'VENDEDOR';
  const isMonitorPreparo = perfil === 'MONITOR_PREPARO';
  const isMonitorDelivery = perfil === 'MONITOR_DELIVERY';
  const isModoMonitorExclusivo = isMonitorPreparo || isMonitorDelivery;
  const isDonoOuAdmin = perfil === 'DONO' || perfil === 'ADMIN';
  const isAdmin = perfil === 'ADMIN';
  const unidadeAtivaResumo = sessao.unidades.find((u) => u.id === sessao.unidadeAtivaId);
  const nomeUnidadeAtiva = snapshot?.empresa.nome || unidadeAtivaResumo?.nome || sessao.empresa.nome;

  const empresaAtiva = snapshot?.empresa || sessao.empresa;
  const statusAssinaturaAtivo = String(empresaAtiva.status_assinatura || 'ATIVO').toUpperCase();
  const diasRestantesLicenca = empresaAtiva.valido_ate
    ? Math.ceil((new Date(empresaAtiva.valido_ate).getTime() - Date.now()) / 86400000)
    : null;
  const licencaBloqueada =
    !isAdmin &&
    (statusAssinaturaAtivo === 'BLOQUEADO' ||
      (diasRestantesLicenca !== null && diasRestantesLicenca < -3));
  const avisoLicenca =
    !isAdmin &&
    !licencaBloqueada &&
    (statusAssinaturaAtivo === 'INADIMPLENTE' ||
      (diasRestantesLicenca !== null && diasRestantesLicenca <= 5));
  const versaoDesatualizada =
    Boolean(configMasterPublica?.versao_minima) &&
    String(configMasterPublica?.versao_minima || '').localeCompare(APP_VERSION_SAAS, undefined, { numeric: true }) > 0;

  if (licencaBloqueada) {
    return (
      <div className="app-shell" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div className="panel-card" style={{ maxWidth: 620, width: '100%', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14, borderColor: 'rgba(239,68,68,0.5)' }}>
          <Lock size={40} color="#f87171" style={{ margin: '0 auto' }} />
          <h2 style={{ fontSize: 20 }}>Acesso Aguardando Liberação do Master</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
            A unidade <strong>{nomeUnidadeAtiva}</strong> está bloqueada ou aguardando validação. Realize o pagamento por uma das formas abaixo e envie o comprovante para liberação pelo Painel Master.
          </p>

          <PagamentoAssinaturaCard
            sessao={sessao}
            planoAtual={empresaAtiva.plano || 'PRO'}
            configMaster={configMasterPublica}
            onNotify={notify}
            onAtualizado={() => carregarDados(sessao)}
          />

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            {configMasterPublica?.whatsapp_suporte && (
              <a
                href={`https://wa.me/${configMasterPublica.whatsapp_suporte.replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="btn"
                style={{ textDecoration: 'none' }}
              >
                Suporte WhatsApp
              </a>
            )}
            {configMasterPublica?.telegram_master && (
              <a
                href={`https://t.me/${configMasterPublica.telegram_master.replace(/^@/, '').trim()}`}
                target="_blank"
                rel="noreferrer"
                className="btn"
                style={{ textDecoration: 'none' }}
              >
                Suporte Telegram
              </a>
            )}
            <button type="button" className="btn btn-danger" onClick={handleSolicitarSaida}>
              <LogOut size={14} /> Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  const boasVindasPendente = (() => {
    if (isAdmin) return false;
    void boasVindasTick;
    try {
      return localStorage.getItem(`gn360_boas_vindas_${sessao.unidadeAtivaId}`) === '1';
    } catch (err) {
      registrarErroOperacional('App.boasVindasPendente', err, { empresaId: sessao.unidadeAtivaId }, 'aviso');
      return false;
    }
  })();

  if (boasVindasPendente) {
    return (
      <BoasVindasOnboarding
        sessao={sessao}
        empresa={empresaAtiva}
        onNotify={notify}
        onConcluido={async () => {
          setBoasVindasTick((n) => n + 1);
          await carregarDados(sessao);
        }}
      />
    );
  }

  const hojeYmd = new Date().toISOString().slice(0, 10);
  const comandasAbertasCount = snapshot
    ? snapshot.comandas.filter(
        (c) =>
          c.status === 'ABERTA' &&
          (!isOperador ||
            String(c.operador || '').trim().toLowerCase() ===
              String(sessao.usuario.username || '').trim().toLowerCase())
      ).length
    : 0;
  const deliverysPendentesCount = snapshot
    ? snapshot.delivery.filter((d) => !['ENTREGUE', 'CANCELADO'].includes(d.status)).length
    : 0;
  const contasVencidasOuHojeCount = snapshot
    ? snapshot.contasPagar.filter(
        (c) => c.status !== 'PAGO' && String(c.vencimento || '').slice(0, 10) <= hojeYmd
      ).length
    : 0;
  const obrigacoesUrgentesCount = contasVencidasOuHojeCount || (snapshot?.kpis.obrigacoesPendentesCount || 0);
  const permitirEstoqueNegativo = snapshot?.configsExtras.permitirEstoqueNegativo ?? false;
  const linkExterno =
    snapshot?.configsExtras.spreadsheetUrl ||
    snapshot?.configsExtras.driveUrl ||
    statusSync.planilhaEspelhoUrl ||
    statusSync.drivePastaUrl;

  const titulosAbas: Record<AbaAtiva, string> = {
    pdv: '⚡ PDV Balcão',
    comandas: '🧾 Comandas Balcão',
    delivery: '🛵 Módulo Delivery',
    monitor: '🖥️ Monitor Preparo',
    monitor_delivery: '🛵 Monitor Delivery',
    dashboard: '📊 Panorama 360°',
    estoque: '📦 Estoque & Preços',
    financeiro: '💵 Financeiro & Obrigações',
    central: '🧠 Painel Inteligente',
    relatorios: '📄 Relatórios PDF',
    clientes: '👤 Clientes',
    equipe: '👥 Equipe',
    motoboys: '🛵 Motoboys',
    config: '⚙️ Configuração',
    master: '👑 Master SaaS'
  };

  return (
    <div className="app-shell">
      <Header
        sessao={sessao}
        nomeUnidadeAtiva={isAdmin && !modoSuporteAdmin ? 'Painel Master SaaS — Sistema' : nomeUnidadeAtiva}
        statusSync={statusSync}
        sincronizando={sincronizando}
        obrigacoesPendentesCount={obrigacoesUrgentesCount}
        podeVerFinanceiro={!isOperador && (!isAdmin || modoSuporteAdmin)}
        isMasterAdminMode={isAdmin && !modoSuporteAdmin}
        somenteMonitor={isModoMonitorExclusivo}
        linkExternoPlanilhaOuDrive={isAdmin && !modoSuporteAdmin ? '' : linkExterno}
        onAbrirPlanilha={() => {
          const wUrl =
            snapshot?.configsExtras?.webappUrl ||
            localStorage.getItem(`gn360_webapp_url_${sessao.unidadeAtivaId}`) ||
            '';
          if (wUrl && wUrl.startsWith('http')) {
            void fetch(wUrl, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'LIBERAR_ACESSO_PAINEL',
                empresa_id: sessao.unidadeAtivaId,
                session_token: sessao.token
              })
            }).catch((err) => registrarErroOperacional('App.liberarAcessoPainelWebhook', err, { empresaId: sessao.unidadeAtivaId }, 'aviso'));
          }
        }}
        onTrocarUnidade={handleTrocarUnidade}
        onSincronizar={() => void handleSincronizarManual()}
        onIrParaFinanceiro={() => {
          if (!isOperador) {
            setFinanceiroSubAba('pagar');
            setFinanceiroNavTick((n) => n + 1);
            setAbaAtiva('financeiro');
            setMostrarMenuModulos(false);
          }
        }}
        onIrParaConfig={() => {
          if (isDonoOuAdmin) {
            setAbaAtiva(isAdmin && !modoSuporteAdmin ? 'master' : 'config');
            setMostrarMenuModulos(false);
          }
        }}
        onSair={handleSolicitarSaida}
      />

      {isAdmin && modoSuporteAdmin && (
        <div className="no-print" style={{ background: 'rgba(139,92,246,0.22)', borderBottom: '1px solid rgba(167,139,250,0.5)', padding: '9px 18px', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span>
            🛡️ <strong>MODO SUPORTE ATIVO</strong> em <strong>{nomeUnidadeAtiva}</strong> (autorizado pelo Dono)
          </span>
          <button
            type="button"
            className="btn btn-xs btn-primary"
            onClick={() => {
              setModoSuporteAdmin(false);
              setAbaAtiva('master');
            }}
          >
            🔙 Voltar ao Painel Master
          </button>
        </div>
      )}

      {versaoDesatualizada && (
        <div className="no-print" style={{ background: 'rgba(56,189,248,0.16)', borderBottom: '1px solid rgba(56,189,248,0.4)', padding: '8px 18px', fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span>
            🚀 Nova versão disponível (<strong>v{configMasterPublica?.versao_minima}</strong>). Versão atual: v{APP_VERSION_SAAS}.
            {configMasterPublica?.notas_versao ? ` — ${configMasterPublica.notas_versao}` : ''}
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(configMasterPublica?.link_atualizacao_win || configMasterPublica?.link_atualizacao) && (
              <a
                href={configMasterPublica?.link_atualizacao_win || configMasterPublica?.link_atualizacao}
                target="_blank"
                rel="noreferrer"
                className="btn btn-xs btn-primary"
                style={{ textDecoration: 'none' }}
              >
                Windows (.exe)
              </a>
            )}
            {configMasterPublica?.link_atualizacao_android && (
              <a
                href={configMasterPublica.link_atualizacao_android}
                target="_blank"
                rel="noreferrer"
                className="btn btn-xs btn-success"
                style={{ textDecoration: 'none' }}
              >
                Android (.apk)
              </a>
            )}
            {configMasterPublica?.link_atualizacao_ios && (
              <a
                href={configMasterPublica.link_atualizacao_ios}
                target="_blank"
                rel="noreferrer"
                className="btn btn-xs"
                style={{ textDecoration: 'none' }}
              >
                Apple (.ipa)
              </a>
            )}
            <button type="button" className="btn btn-xs" onClick={() => window.location.reload()}>
              Atualizar Web
            </button>
          </div>
        </div>
      )}

      {avisoLicenca && (
        <div className="no-print" style={{ background: 'rgba(245,158,11,0.16)', borderBottom: '1px solid rgba(245,158,11,0.45)', padding: '8px 18px', fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span>
            ⚠️ <strong>Aviso de Assinatura ({empresaAtiva.plano}):</strong>{' '}
            {diasRestantesLicenca !== null && diasRestantesLicenca <= 0
              ? 'Licença vencida! Regularize para evitar bloqueio.'
              : `Vence em ${diasRestantesLicenca} dia(s).`}
            {configMasterPublica?.chave_pix_admin ? ` PIX: ${configMasterPublica.chave_pix_admin}` : ''}
          </span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button type="button" className="btn btn-xs btn-primary" onClick={() => setAbaAtiva('config')}>
              Enviar Comprovante
            </button>
          </div>
        </div>
      )}

      {/* FAIXA SUPERIOR FIXA DE KPIS CLICÁVEIS (EXIBIDA APENAS NA PÁGINA INICIAL DOS CARDS E NO PANORAMA 360°) */}
      {snapshot && !isModoMonitorExclusivo && (!isAdmin || modoSuporteAdmin) && (mostrarMenuModulos || abaAtiva === 'dashboard') && (
        <section className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!isOperador && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingInline: 18, paddingTop: 10 }}>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => {
                  setOcultarValoresKpi((prev) => {
                    const next = !prev;
                    localStorage.setItem('gn360_ocultar_valores_kpi', next ? '1' : '0');
                    return next;
                  });
                }}
                title={ocultarValoresKpi ? 'Exibir valores financeiros' : 'Ocultar valores financeiros'}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                {ocultarValoresKpi ? <Eye size={14} /> : <EyeOff size={14} />}
                <span>{ocultarValoresKpi ? 'Exibir valores' : 'Ocultar valores'}</span>
              </button>
            </div>
          )}
          <div className="kpi-ribbon-6" style={isOperador ? { gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' } : undefined}>
            {!isOperador && (
              <>
                <button
                  type="button"
                  className="kpi-ribbon-card"
                  onClick={() => {
                    setAbaAtiva('dashboard');
                    setMostrarMenuModulos(false);
                  }}
                  title="Clique para ver o Panorama Financeiro 360°"
                >
                  <div className="kpi-ribbon-lbl">
                    <span>Faturamento Hoje</span>
                    <span>💰</span>
                  </div>
                  <div className="kpi-ribbon-val green">
                    {ocultarValoresKpi ? '••••••' : formatarMoeda(snapshot.kpis.faturamentoDia)}
                  </div>
                </button>

                <button
                  type="button"
                  className="kpi-ribbon-card"
                  onClick={() => {
                    setAbaAtiva('dashboard');
                    setMostrarMenuModulos(false);
                  }}
                  title="Clique para ver o Panorama Financeiro 360°"
                >
                  <div className="kpi-ribbon-lbl">
                    <span>Faturamento Mês</span>
                    <span>📅</span>
                  </div>
                  <div className="kpi-ribbon-val purple">
                    {ocultarValoresKpi ? '••••••' : formatarMoeda(snapshot.kpis.faturamentoMes)}
                  </div>
                </button>

                <button
                  type="button"
                  className="kpi-ribbon-card"
                  onClick={() => {
                    setAbaAtiva('dashboard');
                    setMostrarMenuModulos(false);
                  }}
                  title="Clique para ver Saldo e Fluxo de Caixa"
                >
                  <div className="kpi-ribbon-lbl">
                    <span>Saldo Caixa</span>
                    <span>💵</span>
                  </div>
                  <div className={`kpi-ribbon-val ${!ocultarValoresKpi && snapshot.kpis.saldoCaixa < 0 ? 'red' : 'blue'}`}>
                    {ocultarValoresKpi ? '••••••' : formatarMoeda(snapshot.kpis.saldoCaixa)}
                  </div>
                </button>

                <button
                  type="button"
                  className="kpi-ribbon-card"
                  onClick={() => {
                    setAbaAtiva('estoque');
                    setMostrarMenuModulos(false);
                  }}
                  title="Clique para ver Estoque & Preços"
                >
                  <div className="kpi-ribbon-lbl">
                    <span>Valor Estoque</span>
                    <span>📦</span>
                  </div>
                  <div className="kpi-ribbon-val">
                    {ocultarValoresKpi ? '••••••' : formatarMoeda(snapshot.kpis.valorEstoqueVenda)}
                  </div>
                </button>
              </>
            )}

          <button
            type="button"
            className="kpi-ribbon-card"
            onClick={() => {
              setAbaAtiva('comandas');
              setMostrarMenuModulos(false);
            }}
            title="Clique para ver Comandas Balcão"
          >
            <div className="kpi-ribbon-lbl">
              <span>Comandas Abertas</span>
              <span>🧾</span>
            </div>
            <div className="kpi-ribbon-val yellow">{comandasAbertasCount}</div>
          </button>

          <button
            type="button"
            className="kpi-ribbon-card"
            onClick={() => {
              setDeliverySecaoInicial(null);
              setAbaAtiva('delivery');
              setMostrarMenuModulos(false);
            }}
            title="Clique para ver Módulo Delivery"
          >
            <div className="kpi-ribbon-lbl">
              <span>Deliverys Pendentes</span>
              <span>🛵</span>
            </div>
            <div className="kpi-ribbon-val red">{deliverysPendentesCount}</div>
          </button>
          </div>
        </section>
      )}

      <div
        className="saas-workspace"
        style={{ gridTemplateColumns: '1fr' }}
      >
        <main className="saas-main">
          {!isModoMonitorExclusivo && (!isAdmin || modoSuporteAdmin) && !mostrarMenuModulos && (
            abaAtiva === 'pdv' ? (
              <div
                className="no-print"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: 12,
                  marginBottom: 14
                }}
              >
                <div className="page-title-bar" style={{ marginBottom: 0 }}>
                  <h2>{titulosAbas.pdv}</h2>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setMostrarMenuModulos(true)}
                  >
                    ← Voltar aos Módulos
                  </button>
                </div>
                <div className="page-title-bar" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ClipboardList size={18} color="#d97706" />
                    <span style={{ fontWeight: 700, fontSize: 15 }}>Comandas Balcão</span>
                    {comandasAbertasCount > 0 && (
                      <span className="nav-badge yellow">{comandasAbertasCount}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setAbaAtiva('comandas');
                      setMostrarMenuModulos(false);
                    }}
                  >
                    Ir para Comandas
                  </button>
                </div>
              </div>
            ) : (
              <div className="page-title-bar no-print">
                <h2>{titulosAbas[abaAtiva]}</h2>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setMostrarMenuModulos(true)}
                >
                  ← Voltar aos Módulos
                </button>
              </div>
            )
          )}
          {abaAtiva === 'master' && isAdmin ? (
            <Suspense fallback={<div className="panel-card" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>Carregando Painel Master...</div>}>
              <AdminMasterTab
              sessao={sessao}
              onNotify={notify}
              onSessaoAtualizada={(nova) => setSessao(nova)}
              onAcessarUnidadeSuporte={async (emp) => {
                const jaTem = sessao.unidades.some((u) => u.id === emp.id);
                const novasUnidades = jaTem
                  ? sessao.unidades
                  : [
                      ...sessao.unidades,
                      {
                        id: emp.id,
                        nome: emp.nome,
                        tipo: emp.tipo,
                        grupo_id: emp.grupo_id,
                        ehMatriz: emp.tipo === 'MATRIZ'
                      }
                    ];
                const novaSessao: SessaoAtiva = {
                  ...sessao,
                  unidades: novasUnidades,
                  unidadeAtivaId: emp.id,
                  empresa: emp
                };
                await registrarAcessoSuporteAdmin(novaSessao, emp);
                setModoSuporteAdmin(true);
                setSessao(novaSessao);
                salvarSessaoLocal(novaSessao, true);
                setAbaAtiva('dashboard');
                await carregarDados(novaSessao);
                notify(`Acesso de suporte autorizado na empresa "${emp.nome}".`, 'success');
              }}
            />
            </Suspense>
          ) : !snapshot ? (
            <div className="panel-card" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
              Carregando dados em tempo real...
            </div>
          ) : isMonitorPreparo && snapshot ? (
            <MonitorTab
              sessao={sessao}
              comandas={snapshot.comandas}
              deliverys={snapshot.delivery}
              onNotify={notify}
              onVoltarSistema={() => {}}
            />
          ) : isMonitorDelivery && snapshot ? (
            <MonitorDeliveryTab
              sessao={sessao}
              empresa={snapshot.empresa}
              pedidos={snapshot.delivery}
              motoboys={snapshot.motoboys || []}
              onNotify={notify}
              onAtualizar={() => carregarDados(sessao)}
            />
          ) : mostrarMenuModulos ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              {(() => {
                void guiaInicialTick;
                if (isAdmin || isOperador) return null;
                let dispensado = false;
                try {
                  dispensado = localStorage.getItem(`gn360_guia_dispensado_${sessao.unidadeAtivaId}`) === '1';
                } catch (err) {
                  registrarErroOperacional('App.guiaDispensado', err, { empresaId: sessao.unidadeAtivaId }, 'aviso');
                }
                const incompleto =
                  snapshot.produtos.length === 0 ||
                  snapshot.clientes.length === 0 ||
                  !String(snapshot.empresa.chave_pix || '').trim();
                if (dispensado || !incompleto) return null;
                const marcarGuiaVisto = () => {
                  try {
                    localStorage.setItem(`gn360_guia_dispensado_${sessao.unidadeAtivaId}`, '1');
                  } catch (err) {
                    registrarErroOperacional('App.dispensarGuia', err, { empresaId: sessao.unidadeAtivaId }, 'aviso');
                  }
                  setGuiaInicialTick((n) => n + 1);
                };
                return (
                  <PrimeirosPassosGuia
                    snapshot={snapshot}
                    onIrAba={(abaDestino) => {
                      marcarGuiaVisto();
                      setAbaAtiva(abaDestino);
                      setMostrarMenuModulos(false);
                    }}
                    onDispensar={marcarGuiaVisto}
                  />
                );
              })()}
              {/* VENDAS & ATENDIMENTO */}
              <div>
                <div className="nav-section-label" style={{ marginBottom: 10 }}>
                  Vendas &amp; Atendimento
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: 12
                  }}
                >
                  <button
                    type="button"
                    className="panel-card"
                    onClick={() => {
                      setAbaAtiva('pdv');
                      setMostrarMenuModulos(false);
                    }}
                    style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                  >
                    <ShoppingCart size={22} color="#2563eb" />
                    <strong style={{ fontSize: 15 }}>PDV Balcão</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Venda rápida no caixa</span>
                  </button>

                  <button
                    type="button"
                    className="panel-card"
                    onClick={() => {
                      setAbaAtiva('comandas');
                      setMostrarMenuModulos(false);
                    }}
                    style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <ClipboardList size={22} color="#d97706" />
                      {comandasAbertasCount > 0 && <span className="nav-badge yellow">{comandasAbertasCount}</span>}
                    </div>
                    <strong style={{ fontSize: 15 }}>Comandas Balcão</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Mesas e atendimentos abertos</span>
                  </button>

                  <button
                    type="button"
                    className="panel-card"
                    onClick={() => {
                      setDeliverySecaoInicial(null);
                      setAbaAtiva('delivery');
                      setMostrarMenuModulos(false);
                    }}
                    style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Bike size={22} color="#16a34a" />
                      {deliverysPendentesCount > 0 && <span className="nav-badge warn">{deliverysPendentesCount}</span>}
                    </div>
                    <strong style={{ fontSize: 15 }}>Módulo Delivery</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pedidos, fila e monitores</span>
                  </button>
                </div>
              </div>

              {/* GESTÃO & FINANCEIRO */}
              <div>
                <div className="nav-section-label" style={{ marginBottom: 10 }}>
                  Gestão &amp; Financeiro
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: 12
                  }}
                >
                  {!isOperador && (
                    <button
                      type="button"
                      className="panel-card"
                      onClick={() => {
                        setAbaAtiva('dashboard');
                        setMostrarMenuModulos(false);
                      }}
                      style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                    >
                      <BarChart3 size={22} color="#7c3aed" />
                      <strong style={{ fontSize: 15 }}>Panorama 360°</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Indicadores e resultados</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="panel-card"
                    onClick={() => {
                      setAbaAtiva('estoque');
                      setMostrarMenuModulos(false);
                    }}
                    style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                  >
                    <Package size={22} color="#0284c7" />
                    <strong style={{ fontSize: 15 }}>Estoque &amp; Preços</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Produtos, validades e compras</span>
                  </button>

                  {!isOperador && (
                    <button
                      type="button"
                      className="panel-card"
                      onClick={() => {
                        setFinanceiroSubAba(null);
                        setFinanceiroNavTick((n) => n + 1);
                        setAbaAtiva('financeiro');
                        setMostrarMenuModulos(false);
                      }}
                      style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <DollarSign size={22} color="#059669" />
                        {contasVencidasOuHojeCount > 0 && <span className="nav-badge danger">{contasVencidasOuHojeCount}</span>}
                      </div>
                      <strong style={{ fontSize: 15 }}>Financeiro &amp; Obrigações</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Caixa, pagar, receber e fechamento</span>
                    </button>
                  )}
                </div>
              </div>

              {/* CONTROLE & FECHAMENTO */}
              <div>
                <div className="nav-section-label" style={{ marginBottom: 10 }}>
                  Controle &amp; Fechamento
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: 12
                  }}
                >
                  <button
                    type="button"
                    className="panel-card"
                    onClick={() => {
                      setAbaAtiva('central');
                      setMostrarMenuModulos(false);
                    }}
                    style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                  >
                    <BrainCircuit size={22} color="#6366f1" />
                    <strong style={{ fontSize: 15 }}>Painel Inteligente</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Conferência, fiscal e atalhos</span>
                  </button>

                  {!isOperador && (
                    <button
                      type="button"
                      className="panel-card"
                      onClick={() => {
                        setAbaAtiva('relatorios');
                        setMostrarMenuModulos(false);
                      }}
                      style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                    >
                      <FileText size={22} color="#475569" />
                      <strong style={{ fontSize: 15 }}>Relatórios PDF</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Exportações e fechamentos</span>
                    </button>
                  )}
                </div>
              </div>

              {/* ADMINISTRAÇÃO */}
              {!isOperador && (
                <div>
                  <div className="nav-section-label" style={{ marginBottom: 10 }}>
                    Administração
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                      gap: 12
                    }}
                  >
                    <button
                      type="button"
                      className="panel-card"
                      onClick={() => {
                        setAbaAtiva('clientes');
                        setMostrarMenuModulos(false);
                      }}
                      style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                    >
                      <UserCheck size={22} color="#0d9488" />
                      <strong style={{ fontSize: 15 }}>Clientes</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Cadastro e histórico</span>
                    </button>

                    <button
                      type="button"
                      className="panel-card"
                      onClick={() => {
                        setAbaAtiva('equipe');
                        setMostrarMenuModulos(false);
                      }}
                      style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                    >
                      <Users size={22} color="#2563eb" />
                      <strong style={{ fontSize: 15 }}>Equipe</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Usuários e permissões</span>
                    </button>

                    <button
                      type="button"
                      className="panel-card"
                      onClick={() => {
                        setAbaAtiva('motoboys');
                        setMostrarMenuModulos(false);
                      }}
                      style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                    >
                      <Bike size={22} color="#ea580c" />
                      <strong style={{ fontSize: 15 }}>Motoboys</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Em rota e entregadores</span>
                    </button>

                    {isDonoOuAdmin && (
                      <button
                        type="button"
                        className="panel-card"
                        onClick={() => {
                          setAbaAtiva('config');
                          setMostrarMenuModulos(false);
                        }}
                        style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                      >
                        <Settings size={22} color="#64748b" />
                        <strong style={{ fontSize: 15 }}>Configuração</strong>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>PIX, taxa delivery e integrações</span>
                      </button>
                    )}

                    {isAdmin && (
                      <button
                        type="button"
                        className="panel-card"
                        onClick={() => {
                          setModoSuporteAdmin(false);
                          setAbaAtiva('master');
                          setMostrarMenuModulos(false);
                        }}
                        style={{ textAlign: 'left', cursor: 'pointer', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: 8, padding: 18 }}
                      >
                        <Crown size={22} color="#fbbf24" />
                        <strong style={{ fontSize: 15 }}>Master SaaS</strong>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Painel administrativo global</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {abaAtiva === 'pdv' && (
                <PdvTab
                  sessao={sessao}
                  empresa={snapshot.empresa}
                  produtos={snapshot.produtos}
                  comandas={snapshot.comandas}
                  clientes={snapshot.clientes}
                  permitirEstoqueNegativo={permitirEstoqueNegativo}
                  onIrAba={(aba) => setAbaAtiva(aba as AbaAtiva)}
                  onNotify={notify}
                  onAtualizar={() => carregarDados(sessao)}
                />
              )}

              {abaAtiva === 'comandas' && (
                <ComandasTab
                  sessao={sessao}
                  empresa={snapshot.empresa}
                  comandas={snapshot.comandas}
                  produtos={snapshot.produtos}
                  clientes={snapshot.clientes}
                  caixa={snapshot.caixa}
                  permitirEstoqueNegativo={permitirEstoqueNegativo}
                  onNotify={notify}
                  onAtualizar={() => carregarDados(sessao)}
                />
              )}

              {abaAtiva === 'delivery' && (
                <DeliveryTab
                  sessao={sessao}
                  pedidos={snapshot.delivery}
                  produtos={snapshot.produtos}
                  clientes={snapshot.clientes}
                  motoboys={snapshot.motoboys || []}
                  permitirEstoqueNegativo={permitirEstoqueNegativo}
                  taxaDeliveryPadrao={snapshot.configsExtras.taxaDeliveryPadrao || 0}
                  secaoInicial={deliverySecaoInicial}
                  onIrAba={(aba) => {
                    setAbaAtiva(aba as AbaAtiva);
                    setMostrarMenuModulos(false);
                  }}
                  onNotify={notify}
                  onAtualizar={() => atualizarFatiaSnapshot(sessao, 'delivery')}
                />
              )}

              {abaAtiva === 'monitor_delivery' && (
                <MonitorDeliveryTab
                  sessao={sessao}
                  empresa={snapshot.empresa}
                  pedidos={snapshot.delivery}
                  motoboys={snapshot.motoboys || []}
                  onNotify={notify}
                  onAtualizar={() => atualizarFatiaSnapshot(sessao, 'delivery')}
                />
              )}

              {abaAtiva === 'motoboys' && (
                <MonitorDeliveryTab
                  sessao={sessao}
                  empresa={snapshot.empresa}
                  pedidos={snapshot.delivery}
                  motoboys={snapshot.motoboys || []}
                  somenteCadastro
                  onIrParaPedidoDelivery={() => {
                    setDeliverySecaoInicial('fila');
                    setAbaAtiva('delivery');
                    setMostrarMenuModulos(false);
                  }}
                  onNotify={notify}
                  onAtualizar={() => atualizarFatiaSnapshot(sessao, 'delivery')}
                />
              )}

              {abaAtiva === 'dashboard' && !isOperador && (
                <DashboardTab
                  snapshot={snapshot}
                  podeVerFinanceiro={!isOperador}
                  onIrAba={(aba) => setAbaAtiva(aba as AbaAtiva)}
                  onIrParaObrigacoes={() => {
                    setFinanceiroSubAba('pagar');
                    setFinanceiroNavTick((n) => n + 1);
                    setAbaAtiva('financeiro');
                  }}
                  onAbrirModalFiscal={() => {
                    setAbrirFiscalAoEntrar(true);
                    setAbaAtiva('central');
                  }}
                />
              )}

              {abaAtiva === 'estoque' && (
                <Suspense fallback={<div className="panel-card" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>Carregando Estoque...</div>}>
                  <EstoqueTab
                    sessao={sessao}
                    produtos={snapshot.produtos}
                    compras={snapshot.compras || []}
                    podeEditar={!isOperador}
                    abrirCompraAoEntrar={abrirCompraAoEntrar}
                    onConsumirAbrirCompra={() => setAbrirCompraAoEntrar(false)}
                    onNotify={notify}
                    onAtualizar={() => carregarDados(sessao)}
                  />
                </Suspense>
              )}

              {abaAtiva === 'financeiro' && !isOperador && (
                <Suspense fallback={<div className="panel-card" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>Carregando Financeiro...</div>}>
                  <FinanceiroTab
                    sessao={sessao}
                    snapshot={snapshot}
                    subAbaInicial={financeiroSubAba}
                    subAbaNavTick={financeiroNavTick}
                    onIrConferencia={() => {
                      setAbrirConfAoEntrar(true);
                      setAbaAtiva('central');
                      setMostrarMenuModulos(false);
                    }}
                    onIrFechamentoFiscal={() => {
                      setAbrirFiscalAoEntrar(true);
                      setAbaAtiva('central');
                      setMostrarMenuModulos(false);
                    }}
                    onNotify={notify}
                    onAtualizar={() => carregarDados(sessao)}
                  />
                </Suspense>
              )}

              {abaAtiva === 'clientes' && !isOperador && (
                <ClientesTab
                  sessao={sessao}
                  snapshot={snapshot}
                  onNotify={notify}
                  onAtualizar={() => atualizarFatiaSnapshot(sessao, 'clientes')}
                  onIrParaFiados={() => {
                    setFinanceiroSubAba('receber');
                    setFinanceiroNavTick((n) => n + 1);
                    setAbaAtiva('financeiro');
                  }}
                />
              )}

              {abaAtiva === 'equipe' && !isOperador && (
                <EquipeTab
                  sessao={sessao}
                  usuarios={snapshot.usuarios}
                  onNotify={notify}
                  onAtualizar={() => carregarDados(sessao)}
                />
              )}

              {abaAtiva === 'central' && (
                <Suspense fallback={<div className="panel-card" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>Carregando Central Operacional...</div>}>
                  <CentralOperacionalTab
                    sessao={sessao}
                    snapshot={snapshot}
                    podeVerGestao={!isOperador}
                    statusSync={statusSync}
                    abrirFiscalAoEntrar={abrirFiscalAoEntrar}
                    onLimparAbrirFiscal={() => setAbrirFiscalAoEntrar(false)}
                    abrirConfAoEntrar={abrirConfAoEntrar}
                    onLimparAbrirConf={() => setAbrirConfAoEntrar(false)}
                    onIrAba={(aba) => {
                      setAbaAtiva(aba as AbaAtiva);
                      setMostrarMenuModulos(false);
                    }}
                    onAbrirCompra={() => {
                      setAbrirCompraAoEntrar(true);
                      setAbaAtiva('estoque');
                      setMostrarMenuModulos(false);
                    }}
                    onRecalcularEstoque={handleRecalcularEstoqueCentral}
                    onGerarPacoteRelatorios={() => void handleGerarPacoteCentral()}
                    onFazerBackupLocal={handleBackupLocalCentral}
                    onSincronizarDrive={handleSincronizarDriveCentral}
                    onNotify={notify}
                    onAtualizar={() => carregarDados(sessao)}
                  />
                </Suspense>
              )}

              {abaAtiva === 'relatorios' && !isOperador && (
                <Suspense fallback={<div className="panel-card" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>Carregando Relatórios...</div>}>
                  <RelatoriosTab sessao={sessao} snapshot={snapshot} statusSync={statusSync} onNotify={notify} />
                </Suspense>
              )}

              {abaAtiva === 'monitor' && (
                <MonitorTab
                  sessao={sessao}
                  comandas={snapshot.comandas}
                  deliverys={snapshot.delivery}
                  onNotify={notify}
                  onVoltarSistema={() => setMostrarMenuModulos(true)}
                />
              )}

              {abaAtiva === 'config' && isDonoOuAdmin && (
                <Suspense fallback={<div className="panel-card" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>Carregando Configurações...</div>}>
                  <ConfigTab
                    sessao={sessao}
                    snapshot={snapshot}
                    statusSync={statusSync}
                    onNotify={notify}
                    onRefreshSyncStatus={() => atualizarStatusSync(sessao)}
                    onUnidadesAtualizadas={handleUnidadesAtualizadas}
                    onAtualizarDados={() => carregarDados(sessao)}
                    onIrAba={(abaDestino) => {
                      setAbaAtiva(abaDestino);
                      setMostrarMenuModulos(false);
                    }}
                  />
                </Suspense>
              )}
            </>
          )}
        </main>
      </div>

      {modalSairAberto && (
        <div className="modal-overlay no-print">
          <div className="panel-card" style={{ maxWidth: 440, width: '100%', borderColor: 'var(--border-accent)' }}>
            <h3 style={{ fontSize: 17, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
              {isOperador ? <Lock size={18} color="#fbbf24" /> : <LogOut size={18} color="#f87171" />}
              <span>{isOperador ? 'Conferência de Caixa Pendente?' : 'Encerrar Sessão'}</span>
            </h3>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.5, marginBottom: 18 }}>
              {isOperador ? (
                <>
                  Atenção Operador: você já realizou a <strong>Conferência do seu Caixa / Turno</strong> antes de deslogar?
                  <br />
                  <br />
                  Caso saia sem conferência registrada hoje, a gerência será notificada automaticamente.
                </>
              ) : (
                <>
                  Deseja realmente encerrar sua sessão na unidade <strong>{nomeUnidadeAtiva}</strong>?
                </>
              )}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              {isOperador ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setModalSairAberto(false);
                      setAbaAtiva('central');
                    }}
                    disabled={saindo}
                  >
                    Voltar à Conferência
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => void handleConfirmarSaida()}
                    disabled={saindo}
                  >
                    {saindo ? 'Saindo...' : 'Sim, já conferi e quero Sair'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setModalSairAberto(false)}
                    disabled={saindo}
                  >
                    Permanecer Conectado
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => void handleConfirmarSaida()}
                    disabled={saindo}
                  >
                    {saindo ? 'Saindo...' : 'Sair Agora'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {printPreview && (
        <div
          className="modal-overlay no-print"
          style={{ zIndex: 1300 }}
          onClick={() => setPrintPreview(null)}
        >
          <div
            className="panel-card"
            style={{ maxWidth: 440, width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column', gap: 12, borderColor: 'var(--border-accent)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
              <strong style={{ fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Printer size={17} color="#c4b5fd" />
                <span>{printPreview.titulo}</span>
              </strong>
              <button
                type="button"
                className="btn btn-danger btn-xs"
                onClick={() => setPrintPreview(null)}
                aria-label="Fechar impressão"
              >
                <X size={15} /> Fechar
              </button>
            </div>

            <div
              style={{
                background: '#ffffff',
                color: '#000000',
                padding: 14,
                borderRadius: 10,
                overflowY: 'auto',
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: printPreview.largura === '58mm' ? 11 : 12,
                lineHeight: 1.35,
                maxHeight: '55vh'
              }}
              dangerouslySetInnerHTML={{ __html: printPreview.htmlBody }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => imprimirViaIframeOculto(printPreview.htmlBody, printPreview.largura)}
              >
                <Printer size={15} /> Imprimir
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={async () => {
                  try {
                    if (navigator.share) {
                      await navigator.share({
                        title: printPreview.titulo,
                        text: printPreview.textoLimpo
                      });
                    } else if (navigator.clipboard) {
                      await navigator.clipboard.writeText(printPreview.textoLimpo);
                      notify('Cupom copiado! Cole no app da sua impressora Bluetooth (ex: RawBT).', 'success');
                    }
                  } catch (err) {
                    registrarErroOperacional('App.compartilharCupom', err, undefined, 'aviso');
                    if (navigator.clipboard) {
                      await navigator.clipboard.writeText(printPreview.textoLimpo);
                      notify('Texto do cupom copiado para a área de transferência!', 'success');
                    }
                  }
                }}
              >
                <Share2 size={15} /> Enviar / Bluetooth
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="toast-stack no-print">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.tipo}`}>
            {t.texto}
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
