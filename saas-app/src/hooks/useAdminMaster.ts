import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  analisarComprovanteSaasAdmin,
  atualizarLicencaEmpresaAdmin,
  criarEmpresaPeloAdmin,
  criarUsuarioEquipe,
  editarUsuarioEquipe,
  obterContagemIndicacoesMapa,
  obterCreditosIndicacaoMapa,
  obterModoCobrancaEmpresa,
  type ContagemIndicacoesEmpresa,
  excluirEmpresaAdmin,
  obterDadosMasterSaasAdmin,
  registrarFaturaSaasAdmin,
  salvarConfigMasterSaasAdmin,
  salvarMeuPerfilAdmin,
  solicitarCodigoSuporteAdmin
} from '../services/dataRepository';
import { enviarMensagemTelegram } from '../services/telegramService';
import { enviarMensagemWhatsAppEvolution, normalizarTelefoneWhatsAppBr } from '../services/whatsappEvolutionService';
import { getSupabaseConfig } from '../services/supabaseClient';
import { getGoogleClientId } from '../services/googleDriveMirrorService';
import type {
  ComprovantePagamentoSaas, ConfigMasterSaas, Empresa, MasterSaasSnapshot,
  PerfilUsuario, PlanoSaas, SessaoAtiva, StatusAssinatura, Usuario
} from '../types/domain';
import { formatarDataBr, formatarMoeda } from '../utils/formatters';

export type SubAbaMaster = 'licencas' | 'usuarios' | 'pagamentos' | 'perfil' | 'infra';

export interface AdminMasterTabProps {
  sessao: SessaoAtiva;
  onNotify: (msg: string, tipo?: 'success' | 'error' | 'info' | 'warning') => void;
  onSessaoAtualizada: (novaSessao: SessaoAtiva) => void;
  onAcessarUnidadeSuporte: (empresa: Empresa) => Promise<void>;
}

export function addDiasIso(baseYmd: string | undefined, dias: number): string {
  const hoje = new Date();
  const base = baseYmd ? new Date(baseYmd) : hoje;
  const ref = !Number.isNaN(base.getTime()) && base > hoje ? base : hoje;
  return new Date(ref.getTime() + dias * 86400000).toISOString().slice(0, 10);
}

export function useAdminMaster({ sessao, onNotify, onSessaoAtualizada, onAcessarUnidadeSuporte }: AdminMasterTabProps) {
  const [subAba, setSubAba] = useState<SubAbaMaster>('licencas');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dados, setDados] = useState<MasterSaasSnapshot | null>(null);

  // Filtros Licenças
  const [buscaEmp, setBuscaEmp] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('TODOS');

  // Modal Editar Licença
  const [empEditando, setEmpEditando] = useState<Empresa | null>(null);
  const [editPlano, setEditPlano] = useState<PlanoSaas>('PRO');
  const [editStatus, setEditStatus] = useState<StatusAssinatura>('ATIVO');
  const [editValidoAte, setEditValidoAte] = useState('');

  // Modal Nova Empresa
  const [modalNovaEmp, setModalNovaEmp] = useState(false);
  const [novaEmpNome, setNovaEmpNome] = useState('');
  const [novaEmpDono, setNovaEmpDono] = useState('');
  const [novaEmpCnpj, setNovaEmpCnpj] = useState('');
  const [novaEmpTel, setNovaEmpTel] = useState('');
  const [novaEmpCidade, setNovaEmpCidade] = useState('');
  const [novaEmpPlano, setNovaEmpPlano] = useState<'MOVIMENTACAO' | PlanoSaas>('MOVIMENTACAO');
  const [novaEmpStatus, setNovaEmpStatus] = useState<StatusAssinatura>('ATIVO');
  const [novaEmpValidoAte, setNovaEmpValidoAte] = useState('');
  const [novaEmpUser, setNovaEmpUser] = useState('');
  const [novaEmpEmail, setNovaEmpEmail] = useState('');
  const [novaEmpSenha, setNovaEmpSenha] = useState('');

  // Modal Confirmação de Suporte Técnico (Código enviado ao Dono)
  const [suporteAlvo, setSuporteAlvo] = useState<Empresa | null>(null);
  const [suporteCodigoEsperado, setSuporteCodigoEsperado] = useState('');
  const [suporteExpiraEm, setSuporteExpiraEm] = useState(0);
  const [suporteCodigoDigitado, setSuporteCodigoDigitado] = useState('');

  // Filtros Usuários Globais
  const [buscaUsr, setBuscaUsr] = useState('');
  const [filtroEmpUsr, setFiltroEmpUsr] = useState('');
  const [modalNovoUsr, setModalNovoUsr] = useState(false);
  const [novoUsrEmpId, setNovoUsrEmpId] = useState('');
  const [novoUsrUsername, setNovoUsrUsername] = useState('');
  const [novoUsrNome, setNovoUsrNome] = useState('');
  const [novoUsrEmail, setNovoUsrEmail] = useState('');
  const [novoUsrPerfil, setNovoUsrPerfil] = useState<PerfilUsuario>('DONO');
  const [novoUsrSenha, setNovoUsrSenha] = useState('');

  const [usrEditando, setUsrEditando] = useState<Usuario | null>(null);
  const [editUsrNome, setEditUsrNome] = useState('');
  const [editUsrUsername, setEditUsrUsername] = useState('');
  const [editUsrEmail, setEditUsrEmail] = useState('');
  const [editUsrPerfil, setEditUsrPerfil] = useState<PerfilUsuario>('DONO');
  const [editUsrSenha, setEditUsrSenha] = useState('');

  // Pagamentos & Comprovantes
  const [filtroComprovante, setFiltroComprovante] = useState<'TODOS' | 'PENDENTE' | 'APROVADO' | 'RECUSADO'>('TODOS');
  const [comprovanteAnexoModal, setComprovanteAnexoModal] = useState<ComprovantePagamentoSaas | null>(null);

  const [fatEmpId, setFatEmpId] = useState('');
  const [fatValor, setFatValor] = useState('120');
  const [fatForma, setFatForma] = useState('PIX');
  const [fatRef, setFatRef] = useState(new Date().toISOString().slice(0, 7));
  const [fatRenovar30, setFatRenovar30] = useState(true);

  // Meu Perfil Admin + Config SaaS
  const [admUsername, setAdmUsername] = useState(sessao.usuario.username || '');
  const [admNome, setAdmNome] = useState(sessao.usuario.nome || '');
  const [admEmail, setAdmEmail] = useState(sessao.usuario.email || '');
  const [admSenha, setAdmSenha] = useState('');
  const [cfgMaster, setCfgMaster] = useState<ConfigMasterSaas>({
    valor_start: 89,
    valor_pro: 169,
    valor_enterprise: 269,
    chave_pix_admin: '',
    whatsapp_suporte: '',
    telegram_bot_token_admin: '',
    telegram_chat_id_admin: '',
    versao_minima: '2.0.0',
    link_atualizacao: '',
    link_checkout_pix: '',
    formas_pagamento_ativas: ['PIX', 'Cartão', 'Boleto', 'Transferência'],
    instrucoes_pagamento: ''
  });

  // Infraestrutura Técnica (editável pelo Admin)
  const [infraSupaUrl, setInfraSupaUrl] = useState(() => getSupabaseConfig().url);
  const [infraSupaKey, setInfraSupaKey] = useState(() => getSupabaseConfig().anonKey);
  const [infraGoogleId, setInfraGoogleId] = useState(() => getGoogleClientId());
  const [creditosIndicacao, setCreditosIndicacao] = useState<Record<string, number>>({});
  const [contagemIndicacoes, setContagemIndicacoes] = useState<Record<string, ContagemIndicacoesEmpresa>>({});

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const [snap, credMapa, contMapa] = await Promise.all([
        obterDadosMasterSaasAdmin(sessao),
        obterCreditosIndicacaoMapa(sessao),
        obterContagemIndicacoesMapa(sessao)
      ]);
      setDados(snap);
      setCfgMaster(snap.configMaster);
      setCreditosIndicacao(credMapa);
      setContagemIndicacoes(contMapa);
      if (!fatEmpId && snap.empresas.length > 0) {
        const primeira = snap.empresas[0];
        setFatEmpId(primeira.id);
        const modo = obterModoCobrancaEmpresa(primeira.id, snap.configMaster);
        const val =
          modo === 'POR_MOVIMENTACAO'
            ? Number(snap.configMaster.faixa1_valor ?? 120)
            : primeira.plano === 'ENTERPRISE'
            ? snap.configMaster.valor_enterprise
            : primeira.plano === 'PRO'
            ? snap.configMaster.valor_pro
            : snap.configMaster.valor_start;
        setFatValor(String(val));
      }
      if (!novoUsrEmpId && snap.empresas.length > 0) setNovoUsrEmpId(snap.empresas[0].id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao carregar Master SaaS.', 'error');
    } finally {
      setLoading(false);
    }
  }, [sessao, onNotify, fatEmpId, novoUsrEmpId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const kpis = useMemo(() => {
    const emps = dados?.empresas || [];
    const cfg = dados?.configMaster || cfgMaster;
    let ativas = 0;
    let trial = 0;
    let bloqueadas = 0;
    let vencendo7d = 0;
    let mrr = 0;
    const agora = Date.now();

    for (const e of emps) {
      const st = String(e.status_assinatura || 'TRIAL').toUpperCase();
      if (st === 'ATIVO') {
        ativas += 1;
        const modo = obterModoCobrancaEmpresa(e.id, cfg);
        mrr +=
          modo === 'POR_MOVIMENTACAO'
            ? Number(cfg.faixa1_valor ?? 120)
            : e.plano === 'ENTERPRISE'
            ? cfg.valor_enterprise
            : e.plano === 'PRO'
            ? cfg.valor_pro
            : cfg.valor_start;
      } else if (st === 'TRIAL') {
        trial += 1;
      } else if (st === 'BLOQUEADO' || st === 'INADIMPLENTE') {
        bloqueadas += 1;
      }
      if (e.valido_ate) {
        const diff = (new Date(e.valido_ate).getTime() - agora) / 86400000;
        if (diff >= -1 && diff <= 7) vencendo7d += 1;
      }
    }
    return {
      total: emps.length,
      ativas,
      trial,
      bloqueadas,
      vencendo7d,
      mrr,
      usuariosTotal: (dados?.usuarios || []).length
    };
  }, [dados, cfgMaster]);

  const empresasVencendo = useMemo(() => {
    const agora = Date.now();
    return (dados?.empresas || [])
      .filter((e) => {
        const st = String(e.status_assinatura || '').toUpperCase();
        if (st === 'BLOQUEADO' || !e.valido_ate) return false;
        const diff = Math.ceil((new Date(e.valido_ate).getTime() - agora) / 86400000);
        return diff <= 5;
      })
      .map((e) => ({
        empresa: e,
        dias: Math.ceil((new Date(e.valido_ate!).getTime() - agora) / 86400000)
      }))
      .sort((a, b) => a.dias - b.dias);
  }, [dados]);

  const empresasFiltradas = useMemo(() => {
    const q = buscaEmp.trim().toLowerCase();
    return (dados?.empresas || []).filter((e) => {
      if (filtroStatus !== 'TODOS' && String(e.status_assinatura || '').toUpperCase() !== filtroStatus) {
        return false;
      }
      if (!q) return true;
      return (
        String(e.nome || '').toLowerCase().includes(q) ||
        String(e.dono_nome || '').toLowerCase().includes(q) ||
        String(e.cnpj || '').toLowerCase().includes(q) ||
        String(e.id || '').toLowerCase().includes(q)
      );
    });
  }, [dados, buscaEmp, filtroStatus]);

  const usuariosFiltrados = useMemo(() => {
    if (!filtroEmpUsr) return [];
    const q = buscaUsr.trim().toLowerCase();
    return (dados?.usuarios || []).filter((u) => {
      if (filtroEmpUsr === '__TODAS__') {
        // Exibe todos os usuários de todas as empresas
      } else if (filtroEmpUsr === '__ADMIN__') {
        if (u.perfil !== 'ADMIN') return false;
      } else if (u.empresa_id !== filtroEmpUsr || u.perfil === 'ADMIN') {
        return false;
      }
      if (!q) return true;
      return (
        String(u.nome || '').toLowerCase().includes(q) ||
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q)
      );
    });
  }, [dados, buscaUsr, filtroEmpUsr]);

  const mapaEmpresas = useMemo(() => {
    const m = new Map<string, Empresa>();
    for (const e of dados?.empresas || []) m.set(e.id, e);
    return m;
  }, [dados]);

  async function handleRenovarRapido(emp: Empresa, dias: number, novoStatus: StatusAssinatura = 'ATIVO') {
    setBusy(true);
    try {
      const novaData = addDiasIso(emp.valido_ate, dias);
      const res = await atualizarLicencaEmpresaAdmin(sessao, emp.id, {
        plano: emp.plano,
        status_assinatura: novoStatus,
        valido_ate: novaData
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleExcluirEmpresa(emp: Empresa) {
    const conf = window.prompt(
      `ATENÇÃO: Isso excluirá permanentemente a empresa "${emp.nome}" e todos os dados vinculados.\n\nDigite EXCLUIR para confirmar:`
    );
    if (conf?.trim().toUpperCase() !== 'EXCLUIR') {
      onNotify('Exclusão cancelada.', 'info');
      return;
    }
    setBusy(true);
    try {
      const res = await excluirEmpresaAdmin(sessao, emp.id);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function enviarOuAbrirWhatsAppEmpresa(emp: Empresa, texto: string) {
    const numero = normalizarTelefoneWhatsAppBr(emp.telefone || '');
    if (numero.length < 10) {
      onNotify(`A empresa "${emp.nome}" não tem telefone/WhatsApp cadastrado.`, 'warning');
      return;
    }
    const urlEvo = String(cfgMaster.evolution_api_url || '').trim();
    const keyEvo = String(cfgMaster.evolution_api_key || '').trim();
    const instEvo = String(cfgMaster.evolution_instancia_padrao || 'mk-gestao').trim();
    if (urlEvo && keyEvo && instEvo) {
      const env = await enviarMensagemWhatsAppEvolution({ url: urlEvo, instance: instEvo, apiKey: keyEvo }, numero, texto);
      if (env.ok) {
        onNotify(`WhatsApp enviado para ${emp.dono_nome || emp.nome}!`, 'success');
        return;
      }
    }
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
    onNotify(`Abrindo WhatsApp Web para ${emp.dono_nome || emp.nome}.`, 'info');
  }

  async function abrirWhatsAppEmpresa(emp: Empresa, textoCustom?: string) {
    if (textoCustom && textoCustom.trim()) {
      await enviarOuAbrirWhatsAppEmpresa(emp, textoCustom.trim());
      return;
    }
    const fone = normalizarTelefoneWhatsAppBr(emp.telefone || '');
    if (fone.length < 10) {
      onNotify(`A empresa "${emp.nome}" não tem telefone/WhatsApp cadastrado.`, 'warning');
      return;
    }
    const msg = window.prompt(`Enviar mensagem no WhatsApp para ${emp.dono_nome || emp.nome}:`);
    if (!msg || !msg.trim()) return;
    await enviarOuAbrirWhatsAppEmpresa(emp, `💬 *Suporte MK Gestão 360°*\n${msg.trim()}`);
  }

  async function conversarTelegramEmpresa(emp: Empresa) {
    if (!emp.telegram_bot_token || !emp.telegram_chat_id) {
      window.open('https://web.telegram.org/', '_blank', 'noopener,noreferrer');
      onNotify(`Telegram da empresa "${emp.nome}" não configurado; abrindo Telegram Web.`, 'info');
      return;
    }
    const msg = window.prompt(
      `Enviar mensagem no Telegram para ${emp.dono_nome || emp.nome}:`
    );
    if (!msg || !msg.trim()) return;
    const res = await enviarMensagemTelegram(
      emp,
      `💬 <b>Mensagem do Suporte MK Gestão 360°</b>\n${msg.trim()}`
    );
    onNotify(res.msg, res.ok ? 'success' : 'error');
  }

  async function enviarLembreteTelegramEmpresa(emp: Empresa, dias?: number) {
    if (!emp.telegram_bot_token || !emp.telegram_chat_id) {
      onNotify(`A empresa "${emp.nome}" não tem Telegram configurado.`, 'warning');
      return;
    }
    const aviso =
      dias !== undefined
        ? dias <= 0
          ? `sua licença venceu em ${formatarDataBr(emp.valido_ate)}`
          : `sua licença vence em ${dias} dia(s) (${formatarDataBr(emp.valido_ate)})`
        : `lembrete de acompanhamento da sua assinatura (${emp.plano})`;
    const res = await enviarMensagemTelegram(
      emp,
      `⏳ <b>Lembrete MK Gestão 360°</b>\nOlá <b>${emp.dono_nome || emp.nome}</b>, ${aviso}.\nRegularize pelo painel em <i>Configurações</i> para evitar bloqueio.`
    );
    onNotify(res.msg, res.ok ? 'success' : 'error');
  }

  function gerarRelatorioMasterSnapshot() {
    const emps = dados?.empresas || [];
    return {
      titulo: 'Relatório Gerencial SaaS — Empresas',
      categoria: 'Financeiro' as const,
      periodoLabel: `Posição em ${formatarDataBr(new Date().toISOString().slice(0, 10))}`,
      subpastaMes: new Date().toISOString().slice(0, 7),
      nomeArquivoPdf: `Relatorio_Master_Empresas_${new Date().toISOString().slice(0, 10)}.pdf`,
      resumo: [
        { label: 'Total Cadastradas', valor: String(kpis.total) },
        { label: 'Ativas', valor: String(kpis.ativas) },
        { label: 'Em Trial', valor: String(kpis.trial) },
        { label: 'Receita Mensal Estimada', valor: formatarMoeda(kpis.mrr) }
      ],
      colunas: ['Empresa', 'Dono', 'Plano', 'Status', 'Validade'],
      linhas: emps.map((e) => [
        e.nome,
        e.dono_nome || '-',
        e.plano || 'PRO',
        e.status_assinatura || 'ATIVO',
        e.valido_ate ? formatarDataBr(e.valido_ate) : 'Sem limite'
      ])
    };
  }

  async function handleAlternarBloqueioEmp(emp: Empresa) {
    const atual = String(emp.status_assinatura || 'ATIVO').toUpperCase();
    const prox: StatusAssinatura = atual === 'BLOQUEADO' ? 'ATIVO' : 'BLOQUEADO';
    setBusy(true);
    try {
      const res = await atualizarLicencaEmpresaAdmin(sessao, emp.id, {
        plano: emp.plano,
        status_assinatura: prox,
        valido_ate: emp.valido_ate
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleIniciarSuporte(emp: Empresa) {
    setBusy(true);
    try {
      const res = await solicitarCodigoSuporteAdmin(sessao, emp);
      onNotify(res.msg, res.ok ? 'info' : 'error');
      if (res.ok && res.codigo) {
        setSuporteAlvo(emp);
        setSuporteCodigoEsperado(res.codigo);
        setSuporteExpiraEm(res.expiraEm || Date.now() + 5 * 60 * 1000);
        setSuporteCodigoDigitado('');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmarCodigoSuporte(e: FormEvent) {
    e.preventDefault();
    if (!suporteAlvo) return;
    if (Date.now() > suporteExpiraEm) {
      onNotify('Código expirado. Solicite um reenvio ao Dono.', 'warning');
      return;
    }
    if (suporteCodigoDigitado.trim() !== suporteCodigoEsperado) {
      onNotify('Código de autorização inválido. Acesso não liberado.', 'error');
      return;
    }
    const alvo = suporteAlvo;
    setSuporteAlvo(null);
    setSuporteCodigoEsperado('');
    setSuporteCodigoDigitado('');
    await onAcessarUnidadeSuporte(alvo);
  }

  async function handleSalvarLicencaModal(e: FormEvent) {
    e.preventDefault();
    if (!empEditando) return;
    setBusy(true);
    try {
      const res = await atualizarLicencaEmpresaAdmin(sessao, empEditando.id, {
        plano: editPlano,
        status_assinatura: editStatus,
        valido_ate: editValidoAte || undefined
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setEmpEditando(null);
        await carregar();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCriarEmpresaMaster(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const planoParaBanco: PlanoSaas = novaEmpPlano === 'MOVIMENTACAO' ? 'PRO' : novaEmpPlano;
      const res = await criarEmpresaPeloAdmin(sessao, {
        nomeEmpresa: novaEmpNome,
        donoNome: novaEmpDono,
        cnpj: novaEmpCnpj,
        telefone: novaEmpTel,
        cidade: novaEmpCidade,
        plano: planoParaBanco,
        statusAssinatura: novaEmpStatus,
        validoAte: novaEmpValidoAte || undefined,
        usernameDono: novaEmpUser,
        emailDono: novaEmpEmail,
        senhaDono: novaEmpSenha
      });
      if (res.ok && res.empresa?.id) {
        const mapa = { ...(cfgMaster.modalidades_por_empresa || {}) };
        mapa[res.empresa.id] =
          novaEmpPlano === 'MOVIMENTACAO' ? 'POR_MOVIMENTACAO' : 'FIXO_POR_PLANO';
        const novoCfg: ConfigMasterSaas = { ...cfgMaster, modalidades_por_empresa: mapa };
        const resCfg = await salvarConfigMasterSaasAdmin(sessao, novoCfg);
        if (resCfg.ok) setCfgMaster(novoCfg);
      }
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setModalNovaEmp(false);
        setNovaEmpNome('');
        setNovaEmpDono('');
        setNovaEmpCnpj('');
        setNovaEmpTel('');
        setNovaEmpCidade('');
        setNovaEmpValidoAte('');
        setNovaEmpUser('');
        setNovaEmpEmail('');
        setNovaEmpSenha('');
        await carregar();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCriarUsuarioGlobal(e: FormEvent) {
    e.preventDefault();
    if (!novoUsrEmpId || !novoUsrUsername.trim() || !novoUsrNome.trim() || novoUsrSenha.length < 4) {
      onNotify('Preencha empresa, login, nome e senha (mínimo 4 caracteres).', 'warning');
      return;
    }
    setBusy(true);
    try {
      const empAlvo = mapaEmpresas.get(novoUsrEmpId);
      const sessaoAlvo: SessaoAtiva = {
        ...sessao,
        unidadeAtivaId: novoUsrEmpId,
        empresa: empAlvo || sessao.empresa
      };
      const res = await criarUsuarioEquipe(sessaoAlvo, {
        username: novoUsrUsername,
        nome: novoUsrNome,
        email: novoUsrEmail,
        perfil: novoUsrPerfil,
        senha: novoUsrSenha
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setModalNovoUsr(false);
        setNovoUsrUsername('');
        setNovoUsrNome('');
        setNovoUsrEmail('');
        setNovoUsrSenha('');
        await carregar();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSalvarEdicaoUsuario(e: FormEvent) {
    e.preventDefault();
    if (!usrEditando) return;
    setBusy(true);
    try {
      const empAlvo = mapaEmpresas.get(usrEditando.empresa_id);
      const sessaoAlvo: SessaoAtiva = {
        ...sessao,
        unidadeAtivaId: usrEditando.empresa_id,
        empresa: empAlvo || sessao.empresa
      };
      const res = await editarUsuarioEquipe(sessaoAlvo, usrEditando, {
        username: editUsrUsername,
        nome: editUsrNome,
        email: editUsrEmail,
        perfil: editUsrPerfil,
        ativo: usrEditando.ativo,
        novaSenha: editUsrSenha.trim() || undefined
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setUsrEditando(null);
        setEditUsrSenha('');
        await carregar();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAnalisarComprovante(
    comp: ComprovantePagamentoSaas,
    aprovar: boolean,
    renovarDias = 30
  ) {
    let motivoRecusa: string | undefined;
    if (!aprovar) {
      const motivo = window.prompt(`Motivo da recusa do comprovante de ${comp.empresa_nome} (opcional):`) ?? '';
      motivoRecusa = motivo.trim() || undefined;
    }
    setBusy(true);
    try {
      const res = await analisarComprovanteSaasAdmin(sessao, comp.id, aprovar, {
        renovarDias,
        motivoRecusa
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await carregar();
    } finally {
      setBusy(false);
    }
  }

  async function handleRegistrarFatura(e: FormEvent) {
    e.preventDefault();
    const empAlvo = mapaEmpresas.get(fatEmpId);
    if (!empAlvo) {
      onNotify('Selecione uma empresa.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await registrarFaturaSaasAdmin(
        sessao,
        {
          empresa_id: empAlvo.id,
          empresa_nome: empAlvo.nome,
          plano: empAlvo.plano,
          valor: Number(fatValor.replace(',', '.')) || 0,
          data_pagamento: new Date().toISOString().slice(0, 10),
          forma: fatForma,
          referencia: fatRef
        },
        fatRenovar30 ? 30 : 0
      );
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        const [anoStr, mesStr] = fatRef.split('-');
        const ano = Number(anoStr);
        const mes = Number(mesStr);
        if (ano > 0 && mes >= 1 && mes <= 12) {
          const proxAno = mes === 12 ? ano + 1 : ano;
          const proxMes = mes === 12 ? 1 : mes + 1;
          setFatRef(`${proxAno}-${String(proxMes).padStart(2, '0')}`);
        }
        await carregar();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSalvarPerfilAdmin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await salvarMeuPerfilAdmin(sessao, {
        username: admUsername,
        nome: admNome,
        email: admEmail,
        novaSenha: admSenha.trim() || undefined
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok && res.sessaoAtualizada) {
        setAdmSenha('');
        onSessaoAtualizada(res.sessaoAtualizada);
        await carregar();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSalvarConfigMaster(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await salvarConfigMasterSaasAdmin(sessao, cfgMaster);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await carregar();
    } finally {
      setBusy(false);
    }
  }

  return {
    sessao, onNotify, onSessaoAtualizada, onAcessarUnidadeSuporte, subAba, setSubAba, loading, busy, setBusy, dados, buscaEmp, setBuscaEmp, filtroStatus, setFiltroStatus, empEditando, setEmpEditando, editPlano, setEditPlano, editStatus, setEditStatus, editValidoAte, setEditValidoAte, modalNovaEmp, setModalNovaEmp, novaEmpNome, setNovaEmpNome, novaEmpDono, setNovaEmpDono, novaEmpCnpj, setNovaEmpCnpj, novaEmpTel, setNovaEmpTel, novaEmpCidade, setNovaEmpCidade, novaEmpPlano, setNovaEmpPlano, novaEmpStatus, setNovaEmpStatus, novaEmpValidoAte, setNovaEmpValidoAte, novaEmpUser, setNovaEmpUser, novaEmpEmail, setNovaEmpEmail, novaEmpSenha, setNovaEmpSenha, suporteAlvo, setSuporteAlvo, setSuporteCodigoEsperado, suporteExpiraEm, suporteCodigoDigitado, setSuporteCodigoDigitado, buscaUsr, setBuscaUsr, filtroEmpUsr, setFiltroEmpUsr, modalNovoUsr, setModalNovoUsr, novoUsrEmpId, setNovoUsrEmpId, novoUsrUsername, setNovoUsrUsername, novoUsrNome, setNovoUsrNome, novoUsrEmail, setNovoUsrEmail, novoUsrPerfil, setNovoUsrPerfil, novoUsrSenha, setNovoUsrSenha, usrEditando, setUsrEditando, editUsrNome, setEditUsrNome, editUsrUsername, setEditUsrUsername, editUsrEmail, setEditUsrEmail, editUsrPerfil, setEditUsrPerfil, editUsrSenha, setEditUsrSenha, filtroComprovante, setFiltroComprovante, comprovanteAnexoModal, setComprovanteAnexoModal, fatEmpId, setFatEmpId, fatValor, setFatValor, fatForma, setFatForma, fatRef, setFatRef, fatRenovar30, setFatRenovar30, admUsername, setAdmUsername, admNome, setAdmNome, admEmail, setAdmEmail, admSenha, setAdmSenha, cfgMaster, setCfgMaster, infraSupaUrl, setInfraSupaUrl, infraSupaKey, setInfraSupaKey, infraGoogleId, setInfraGoogleId, creditosIndicacao, contagemIndicacoes, carregar, kpis, empresasVencendo, empresasFiltradas, usuariosFiltrados, mapaEmpresas, handleRenovarRapido, handleExcluirEmpresa, abrirWhatsAppEmpresa, conversarTelegramEmpresa, enviarLembreteTelegramEmpresa, gerarRelatorioMasterSnapshot, handleAlternarBloqueioEmp, handleIniciarSuporte, handleConfirmarCodigoSuporte, handleSalvarLicencaModal, handleCriarEmpresaMaster, handleCriarUsuarioGlobal, handleSalvarEdicaoUsuario, handleAnalisarComprovante, handleRegistrarFatura, handleSalvarPerfilAdmin, handleSalvarConfigMaster
  };
}
export type AdminMasterState = ReturnType<typeof useAdminMaster>;
