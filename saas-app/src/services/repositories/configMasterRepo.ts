import type {
  ComprovantePagamentoSaas,
  ConfigMasterSaas,
  Empresa,
  FaturaSaas,
  MasterSaasSnapshot,
  PlanoSaas,
  SessaoAtiva,
  StatusAssinatura,
  Usuario
} from '../../types/domain';
import {
  formatarMoeda,
  gerarId,
  sha256Hex
} from '../../utils/formatters';
import { enviarMensagemTelegram } from '../telegramService';
import { registrarErroOperacional } from '../loggerService';
import {
  loadLocalDb,
  saveLocalDb,
  appendLocalLog
} from './localDbSeed';
import {
  getTenantSupabaseClient,
  ehLembrarSessaoAtiva,
  lerJsonLocalStorage,
  lerChaveConfigSaas,
  gravarChaveConfigSaas,
  salvarSessaoLocal
} from './sharedRepoHelpers';
import {
  creditarIndicacaoSePrimeiroPagamento
} from './indicacoesSaasRepo';

export const MASTER_SAAS_CFG_KEY = 'saas_master_cfg_v1';

export const MASTER_SAAS_COMPROVANTES_KEY = 'saas_master_comprovantes_v1';

export const MASTER_SAAS_FATURAS_KEY = 'saas_master_faturas_v1';


export const APP_VERSION_SAAS = '2.1.0';


export const DEFAULT_CONFIG_MASTER_SAAS: ConfigMasterSaas = {
  modo_cobranca: 'POR_MOVIMENTACAO',
  faixa1_limite: 15000,
  faixa1_valor: 120,
  faixa2_limite: 40000,
  faixa2_valor: 200,
  faixa3_valor: 300,
  valor_start: 89,
  valor_pro: 169,
  valor_enterprise: 269,
  chave_pix_admin: '',
  whatsapp_suporte: '',
  telegram_bot_token_admin: '',
  telegram_chat_id_admin: '',
  versao_minima: '2.0.3',
  link_atualizacao: '',
  link_atualizacao_win: 'https://drive.google.com/file/d/1wvhOTaWZUNxHzpDX9Uk3N61hQRWrLhA_/view?usp=drivesdk',
  link_atualizacao_android: 'https://drive.google.com/file/d/1sxezbm88qvmrMt2XOxTOjJyuPVi3cxlf/view?usp=drivesdk',
  link_atualizacao_ios: '',
  notas_versao: '',
  link_checkout_pix: '',
  formas_pagamento_ativas: ['PIX', 'Cartão', 'Boleto', 'Transferência'],
  instrucoes_pagamento: '',
  site_empresa_master: '',
  instagram_master: '',
  facebook_master: '',
  telegram_master: '',
  whatsapp_master: ''
};


export async function notificarAdminSaasTelegram(cfg: ConfigMasterSaas, mensagem: string): Promise<void> {
  const tok = String(cfg.telegram_bot_token_admin || '').trim();
  const chatId = String(cfg.telegram_chat_id_admin || '').trim();
  if (!tok || !chatId) return;
  try {
    await enviarMensagemTelegram(
      {
        nome: 'Master SaaS 360°',
        telegram_bot_token: tok,
        telegram_chat_id: chatId
      } as Empresa,
      mensagem
    );
  } catch (err) {
    registrarErroOperacional('dataRepository.notificarAdminSaasTelegram', err, undefined, 'aviso');
    // non-blocking
  }
}


export async function obterConfigMasterSaasPublica(sessao: SessaoAtiva): Promise<ConfigMasterSaas> {
  const client = getTenantSupabaseClient(sessao);
  const cfg = await lerChaveConfigSaas<ConfigMasterSaas>(
    client,
    'SAAS_MASTER_CONFIG',
    MASTER_SAAS_CFG_KEY,
    DEFAULT_CONFIG_MASTER_SAAS
  );
  return { ...DEFAULT_CONFIG_MASTER_SAAS, ...cfg };
}


export async function obterDadosMasterSaasAdmin(sessao: SessaoAtiva): Promise<MasterSaasSnapshot> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    throw new Error('Acesso restrito ao perfil ADMIN.');
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const [empRes, usrRes, sesRes, cfg, comprovantes, faturas] = await Promise.all([
      client
        .from('empresas')
        .select('id,grupo_id,matriz_id,tipo,nome,dono_nome,cnpj,telefone,cidade,chave_pix,drive_folder_id,planilha_espelho_id,telegram_bot_token,telegram_chat_id,plano,status_assinatura,valido_ate,setup_concluido,created_at,updated_at')
        .order('created_at', { ascending: true }),
      client
        .from('usuarios')
        .select('id,empresa_id,grupo_id,username,nome,email,perfil,ativo,telegram_chat_id,codigo_pareamento_telegram,ultimo_acesso,created_at')
        .order('nome', { ascending: true }),
      client.from('sessoes').select('usuario_id,expires_at').gt('expires_at', new Date().toISOString()),
      lerChaveConfigSaas<ConfigMasterSaas>(client, 'SAAS_MASTER_CONFIG', MASTER_SAAS_CFG_KEY, DEFAULT_CONFIG_MASTER_SAAS),
      lerChaveConfigSaas<ComprovantePagamentoSaas[]>(client, 'SAAS_MASTER_COMPROVANTES', MASTER_SAAS_COMPROVANTES_KEY, []),
      lerChaveConfigSaas<FaturaSaas[]>(client, 'SAAS_MASTER_FATURAS', MASTER_SAAS_FATURAS_KEY, [])
    ]);

    const sessoesPorUsuario: Record<string, number> = {};
    for (const s of (sesRes.data || []) as Array<{ usuario_id?: string }>) {
      const uid = String(s.usuario_id || '');
      if (uid) sessoesPorUsuario[uid] = (sessoesPorUsuario[uid] || 0) + 1;
    }
    sessoesPorUsuario[sessao.usuario.id] = Math.max(1, sessoesPorUsuario[sessao.usuario.id] || 0);

    return {
      empresas: (empRes.data || []) as Empresa[],
      usuarios: (usrRes.data || []) as Usuario[],
      sessoesPorUsuario,
      comprovantes: Array.isArray(comprovantes) ? comprovantes : [],
      faturas: Array.isArray(faturas) ? faturas : [],
      configMaster: { ...DEFAULT_CONFIG_MASTER_SAAS, ...cfg }
    };
  }

  const db = loadLocalDb();
  return {
    empresas: db.empresas || [],
    usuarios: db.usuarios || [],
    sessoesPorUsuario: { [sessao.usuario.id]: 1 },
    comprovantes: lerJsonLocalStorage<ComprovantePagamentoSaas[]>(MASTER_SAAS_COMPROVANTES_KEY, []),
    faturas: lerJsonLocalStorage<FaturaSaas[]>(MASTER_SAAS_FATURAS_KEY, []),
    configMaster: {
      ...DEFAULT_CONFIG_MASTER_SAAS,
      ...lerJsonLocalStorage<ConfigMasterSaas>(MASTER_SAAS_CFG_KEY, DEFAULT_CONFIG_MASTER_SAAS)
    }
  };
}


export async function atualizarLicencaEmpresaAdmin(
  sessao: SessaoAtiva,
  empresaId: string,
  patch: {
    plano?: PlanoSaas;
    status_assinatura?: StatusAssinatura;
    valido_ate?: string;
  }
): Promise<{ ok: boolean; msg: string }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o ADMIN pode alterar licenças.' };
  }

  const client = getTenantSupabaseClient(sessao);
  const agora = new Date().toISOString();
  if (client) {
    const { error } = await client
      .from('empresas')
      .update({ ...patch, updated_at: agora })
      .eq('id', empresaId);
    if (error) return { ok: false, msg: error.message };

    const cfg = await obterConfigMasterSaasPublica(sessao);
    void notificarAdminSaasTelegram(
      cfg,
      `👑 <b>Licença Atualizada — Master SaaS</b>\nEmpresa: <code>${empresaId}</code>\nPlano: <b>${patch.plano || '-'}</b> | Status: <b>${patch.status_assinatura || '-'}</b>\nVálido até: <b>${patch.valido_ate || '-'}</b>`
    );
    return { ok: true, msg: 'Licença da empresa atualizada no Supabase!' };
  }

  const db = loadLocalDb();
  const alvo = db.empresas.find((e) => e.id === empresaId);
  if (!alvo) return { ok: false, msg: 'Empresa não encontrada.' };
  Object.assign(alvo, patch);
  saveLocalDb(db);
  return { ok: true, msg: 'Licença da empresa atualizada!' };
}


export async function criarEmpresaPeloAdmin(
  sessao: SessaoAtiva,
  payload: {
    nomeEmpresa: string;
    donoNome: string;
    cnpj?: string;
    telefone?: string;
    cidade?: string;
    plano: PlanoSaas;
    statusAssinatura: StatusAssinatura;
    validoAte?: string;
    usernameDono: string;
    emailDono?: string;
    senhaDono: string;
  }
): Promise<{ ok: boolean; msg: string; empresa?: Empresa }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o ADMIN pode criar novas empresas pelo Master.' };
  }
  const nomeEmp = payload.nomeEmpresa.trim();
  const uname = payload.usernameDono.trim().toLowerCase();
  const senhaLimpa = payload.senhaDono.trim();
  if (!nomeEmp || !uname || senhaLimpa.length < 4) {
    return { ok: false, msg: 'Informe nome da empresa, login do Dono e senha (mínimo 4 caracteres).' };
  }
  if (uname === 'admin' || uname === 'administrador') {
    return { ok: false, msg: 'Login reservado ao sistema. Escolha outro para o Dono.' };
  }

  const client = getTenantSupabaseClient(sessao);
  const empId = gerarId('EMP');
  const grpId = gerarId('GRP');
  const usrId = gerarId('USR');
  const senhaHash = await sha256Hex(senhaLimpa);

  const novaEmpresa: Empresa = {
    id: empId,
    grupo_id: grpId,
    tipo: 'MATRIZ',
    nome: nomeEmp,
    dono_nome: payload.donoNome.trim() || uname,
    cnpj: payload.cnpj?.trim() || '',
    telefone: payload.telefone?.trim() || '',
    cidade: payload.cidade?.trim() || '',
    chave_pix: '',
    drive_folder_id: '',
    planilha_espelho_id: '',
    plano: payload.plano,
    status_assinatura: payload.statusAssinatura,
    valido_ate: payload.validoAte?.trim() || undefined,
    setup_concluido: true
  };

  if (client) {
    const { data: rpcData, error: rpcErr } = await client.rpc('rpc_criar_empresa_pelo_admin', {
      p_empresa_id: empId,
      p_grupo_id: grpId,
      p_usuario_id: usrId,
      p_nome_empresa: nomeEmp,
      p_dono_nome: novaEmpresa.dono_nome,
      p_cnpj: novaEmpresa.cnpj,
      p_telefone: novaEmpresa.telefone,
      p_cidade: novaEmpresa.cidade,
      p_plano: novaEmpresa.plano,
      p_status_assinatura: novaEmpresa.status_assinatura,
      p_valido_ate: novaEmpresa.valido_ate || null,
      p_username_dono: uname,
      p_email_dono: payload.emailDono?.trim().toLowerCase() || '',
      p_senha_hash: senhaHash
    });
    if (rpcErr) return { ok: false, msg: rpcErr.message };
    const resRpc = rpcData as { ok?: boolean; msg?: string } | null;
    if (!resRpc?.ok) return { ok: false, msg: resRpc?.msg || 'Não foi possível criar a empresa.' };

    return { ok: true, msg: `Empresa "${nomeEmp}" e usuário Dono "${uname}" criados no Supabase!`, empresa: novaEmpresa };
  }

  const db = loadLocalDb();
  if (db.usuarios.some((u) => u.username.toLowerCase() === uname)) {
    return { ok: false, msg: `O login "${uname}" já está em uso.` };
  }
  db.empresas.push(novaEmpresa);
  db.usuarios.push({
    id: usrId,
    empresa_id: empId,
    grupo_id: grpId,
    username: uname,
    nome: novaEmpresa.dono_nome,
    email: payload.emailDono?.trim().toLowerCase() || '',
    senha_hash: senhaHash,
    perfil: 'DONO',
    ativo: true,
    ultimo_acesso: new Date().toISOString()
  });
  saveLocalDb(db);
  return { ok: true, msg: `Empresa "${nomeEmp}" criada com sucesso!`, empresa: novaEmpresa };
}


export async function excluirEmpresaAdmin(
  sessao: SessaoAtiva,
  empresaId: string
): Promise<{ ok: boolean; msg: string }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o ADMIN pode excluir empresas.' };
  }
  if (empresaId === 'EMP-MATRIZ-DEFAULT') {
    return { ok: false, msg: 'A empresa matriz padrão do sistema não pode ser excluída.' };
  }
  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data, error } = await client.rpc('rpc_excluir_empresa_admin', {
      p_empresa_id: empresaId
    });
    if (error) return { ok: false, msg: error.message };
    const res = data as { ok?: boolean; msg?: string } | null;
    return { ok: Boolean(res?.ok), msg: res?.msg || 'Empresa excluída.' };
  }
  const db = loadLocalDb();
  db.empresas = db.empresas.filter((e) => e.id !== empresaId);
  db.usuarios = db.usuarios.filter((u) => u.empresa_id !== empresaId);
  saveLocalDb(db);
  return { ok: true, msg: 'Empresa excluída com sucesso!' };
}


export async function listarComprovantesEmpresa(
  sessao: SessaoAtiva
): Promise<ComprovantePagamentoSaas[]> {
  const client = getTenantSupabaseClient(sessao);
  const todos = await lerChaveConfigSaas<ComprovantePagamentoSaas[]>(
    client,
    'SAAS_MASTER_COMPROVANTES',
    MASTER_SAAS_COMPROVANTES_KEY,
    []
  );
  return (Array.isArray(todos) ? todos : []).filter(
    (c) => c.empresa_id === sessao.unidadeAtivaId
  );
}


export async function enviarComprovantePagamentoEmpresa(
  sessao: SessaoAtiva,
  dados: {
    forma: string;
    valor: number;
    referencia: string;
    observacao?: string;
    anexo_nome?: string;
    anexo_data_url?: string;
  }
): Promise<{ ok: boolean; msg: string; comprovante?: ComprovantePagamentoSaas }> {
  const valorNum = Number(dados.valor) || 0;
  if (valorNum <= 0) return { ok: false, msg: 'Informe o valor pago.' };
  if (!dados.forma.trim()) return { ok: false, msg: 'Selecione a forma de pagamento.' };

  const client = getTenantSupabaseClient(sessao);
  const atuais = await lerChaveConfigSaas<ComprovantePagamentoSaas[]>(
    client,
    'SAAS_MASTER_COMPROVANTES',
    MASTER_SAAS_COMPROVANTES_KEY,
    []
  );

  const novo: ComprovantePagamentoSaas = {
    id: gerarId('CMP'),
    empresa_id: sessao.unidadeAtivaId,
    empresa_nome: sessao.empresa.nome,
    plano: sessao.empresa.plano || 'PRO',
    valor: valorNum,
    forma: dados.forma.trim(),
    referencia: dados.referencia.trim() || new Date().toISOString().slice(0, 7),
    observacao: dados.observacao?.trim() || undefined,
    anexo_nome: dados.anexo_nome || undefined,
    anexo_data_url: dados.anexo_data_url || undefined,
    status: 'PENDENTE',
    criado_em: new Date().toISOString()
  };

  const listaFinal = [novo, ...(Array.isArray(atuais) ? atuais : [])].slice(0, 150);
  await gravarChaveConfigSaas(
    client,
    'SAAS_MASTER_COMPROVANTES',
    MASTER_SAAS_COMPROVANTES_KEY,
    listaFinal
  );

  const cfg = await obterConfigMasterSaasPublica(sessao);
  void notificarAdminSaasTelegram(
    cfg,
    `🧾 <b>Novo Comprovante de Pagamento!</b>\nEmpresa: <b>${sessao.empresa.nome}</b> (${novo.plano})\nForma: <b>${novo.forma}</b>\nValor: <b>${formatarMoeda(novo.valor)}</b>\nRef.: ${novo.referencia}${novo.anexo_nome ? `\nAnexo: ${novo.anexo_nome}` : ''}\n\nAcesse o Painel Master para aprovar e liberar.`
  );

  return {
    ok: true,
    msg: 'Comprovante enviado! O administrador master foi notificado para validar e liberar seu acesso.',
    comprovante: novo
  };
}


export async function analisarComprovanteSaasAdmin(
  sessao: SessaoAtiva,
  comprovanteId: string,
  aprovar: boolean,
  opts?: { renovarDias?: number; motivoRecusa?: string }
): Promise<{ ok: boolean; msg: string }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o ADMIN pode analisar comprovantes.' };
  }
  const client = getTenantSupabaseClient(sessao);
  const atuais = await lerChaveConfigSaas<ComprovantePagamentoSaas[]>(
    client,
    'SAAS_MASTER_COMPROVANTES',
    MASTER_SAAS_COMPROVANTES_KEY,
    []
  );
  const lista = Array.isArray(atuais) ? [...atuais] : [];
  const alvo = lista.find((c) => c.id === comprovanteId);
  if (!alvo) return { ok: false, msg: 'Comprovante não encontrado.' };
  if (alvo.status !== 'PENDENTE') {
    return { ok: false, msg: `Este comprovante já foi analisado (${alvo.status}).` };
  }

  alvo.status = aprovar ? 'APROVADO' : 'RECUSADO';
  alvo.analisado_em = new Date().toISOString();
  if (!aprovar && opts?.motivoRecusa?.trim()) {
    alvo.motivo_recusa = opts.motivoRecusa.trim();
  }

  await gravarChaveConfigSaas(
    client,
    'SAAS_MASTER_COMPROVANTES',
    MASTER_SAAS_COMPROVANTES_KEY,
    lista
  );

  if (aprovar) {
    const dias = opts?.renovarDias ?? 30;
    await registrarFaturaSaasAdmin(
      sessao,
      {
        empresa_id: alvo.empresa_id,
        empresa_nome: alvo.empresa_nome,
        plano: alvo.plano,
        valor: alvo.valor,
        data_pagamento: new Date().toISOString().slice(0, 10),
        forma: alvo.forma,
        referencia: alvo.referencia,
        observacao: `Aprovado via comprovante ${alvo.id}`
      },
      dias
    );
    if (dias <= 0) {
      await atualizarLicencaEmpresaAdmin(sessao, alvo.empresa_id, {
        status_assinatura: 'ATIVO',
        valido_ate: undefined
      });
    }
    const client = getTenantSupabaseClient(sessao);
    const bonusIndicacao = await creditarIndicacaoSePrimeiroPagamento(client, alvo.empresa_id);
    return {
      ok: true,
      msg: bonusIndicacao.creditado
        ? `Comprovante de ${alvo.empresa_nome} aprovado! Fatura registrada, empresa liberada e +1 mensalidade grátis creditada ao indicador.`
        : `Comprovante de ${alvo.empresa_nome} aprovado! Fatura registrada e empresa liberada.`
    };
  }

  return {
    ok: true,
    msg: `Comprovante de ${alvo.empresa_nome} marcado como recusado.`
  };
}


export async function registrarFaturaSaasAdmin(
  sessao: SessaoAtiva,
  fatura: Omit<FaturaSaas, 'id'>,
  renovarDias = 30
): Promise<{ ok: boolean; msg: string }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o ADMIN pode registrar mensalidades SaaS.' };
  }
  const client = getTenantSupabaseClient(sessao);
  const faturas = await lerChaveConfigSaas<FaturaSaas[]>(
    client,
    'SAAS_MASTER_FATURAS',
    MASTER_SAAS_FATURAS_KEY,
    []
  );
  const atuais = Array.isArray(faturas) ? faturas : [];
  const duplicada = atuais.find(
    (f) => f.empresa_id === fatura.empresa_id && String(f.referencia || '') === String(fatura.referencia || '')
  );
  if (duplicada) {
    return {
      ok: false,
      msg: `Já existe uma mensalidade registrada para ${fatura.empresa_nome} na competência ${fatura.referencia}. Selecione o próximo mês.`
    };
  }

  const nova: FaturaSaas = { id: gerarId('FAT'), ...fatura };
  const lista = [nova, ...atuais];
  await gravarChaveConfigSaas(client, 'SAAS_MASTER_FATURAS', MASTER_SAAS_FATURAS_KEY, lista);

  if (renovarDias > 0) {
    let validoAtual: string | undefined;
    if (client) {
      const { data: empRow } = await client
        .from('empresas')
        .select('valido_ate')
        .eq('id', fatura.empresa_id)
        .maybeSingle();
      validoAtual = (empRow as { valido_ate?: string } | null)?.valido_ate;
    } else {
      validoAtual = loadLocalDb().empresas.find((e) => e.id === fatura.empresa_id)?.valido_ate;
    }
    const hoje = new Date();
    const base = validoAtual ? new Date(validoAtual) : hoje;
    const ref = !Number.isNaN(base.getTime()) && base > hoje ? base : hoje;
    const novaData = new Date(ref.getTime() + renovarDias * 86400000).toISOString().slice(0, 10);
    await atualizarLicencaEmpresaAdmin(sessao, fatura.empresa_id, {
      plano: fatura.plano,
      status_assinatura: 'ATIVO',
      valido_ate: novaData
    });
  }

  return { ok: true, msg: `Pagamento ${formatarMoeda(fatura.valor)} registrado para ${fatura.empresa_nome}!` };
}


export async function salvarConfigMasterSaasAdmin(
  sessao: SessaoAtiva,
  cfg: ConfigMasterSaas
): Promise<{ ok: boolean; msg: string }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o ADMIN pode alterar configurações do Master SaaS.' };
  }
  const client = getTenantSupabaseClient(sessao);
  await gravarChaveConfigSaas(client, 'SAAS_MASTER_CONFIG', MASTER_SAAS_CFG_KEY, cfg);
  return { ok: true, msg: 'Configurações do Master SaaS salvas com sucesso!' };
}


export async function salvarMeuPerfilAdmin(
  sessao: SessaoAtiva,
  dados: { username: string; nome: string; email: string; novaSenha?: string }
): Promise<{ ok: boolean; msg: string; sessaoAtualizada?: SessaoAtiva }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Ação exclusiva do perfil ADMIN.' };
  }
  const usernameLimpo = dados.username.trim().toLowerCase();
  const nomeLimpo = dados.nome.trim();
  if (!usernameLimpo || !nomeLimpo) {
    return { ok: false, msg: 'Informe usuário e nome completos.' };
  }
  if (dados.novaSenha && dados.novaSenha.trim().length < 4) {
    return { ok: false, msg: 'A nova senha deve ter pelo menos 4 caracteres.' };
  }

  const patch: Record<string, unknown> = {
    username: usernameLimpo,
    nome: nomeLimpo,
    email: dados.email.trim()
  };
  let novoHash: string | undefined;
  if (dados.novaSenha && dados.novaSenha.trim()) {
    novoHash = await sha256Hex(dados.novaSenha.trim());
    patch.senha_hash = novoHash;
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data: dup } = await client
      .from('usuarios')
      .select('id')
      .eq('username', usernameLimpo)
      .neq('id', sessao.usuario.id)
      .limit(1);
    if (dup && dup.length > 0) {
      return { ok: false, msg: `O login "${usernameLimpo}" já está em uso por outro usuário.` };
    }
    const { error } = await client
      .from('usuarios')
      .update(patch)
      .eq('id', sessao.usuario.id);
    if (error) return { ok: false, msg: error.message };
    if (dados.novaSenha && dados.novaSenha.trim()) {
      await client
        .rpc('definir_senha_usuario', {
          p_usuario_id: sessao.usuario.id,
          p_nova_senha: dados.novaSenha.trim()
        })
        .then(undefined, (err) => registrarErroOperacional('dataRepository.definirSenhaUsuarioRpc', err, undefined, 'critico'));
    }
  } else {
    const db = loadLocalDb();
    const dup = db.usuarios.some(
      (u) => u.id !== sessao.usuario.id && u.username.toLowerCase() === usernameLimpo
    );
    if (dup) return { ok: false, msg: `O login "${usernameLimpo}" já está em uso.` };
    const alvo = db.usuarios.find((u) => u.id === sessao.usuario.id);
    if (!alvo) return { ok: false, msg: 'Usuário ADMIN não encontrado.' };
    alvo.username = usernameLimpo;
    alvo.nome = nomeLimpo;
    alvo.email = dados.email.trim();
    if (novoHash) alvo.senha_hash = novoHash;
    saveLocalDb(db);
  }

  const sessaoAtualizada: SessaoAtiva = {
    ...sessao,
    usuario: {
      ...sessao.usuario,
      username: usernameLimpo,
      nome: nomeLimpo,
      email: dados.email.trim()
    }
  };
  salvarSessaoLocal(sessaoAtualizada, ehLembrarSessaoAtiva());
  return { ok: true, msg: 'Usuário e senha do ADMIN atualizados com sucesso!', sessaoAtualizada };
}


export async function derrubarSessoesUsuarioAdmin(
  sessao: SessaoAtiva,
  usuarioId: string
): Promise<{ ok: boolean; msg: string }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o ADMIN pode encerrar sessões remotamente.' };
  }
  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client.from('sessoes').delete().eq('usuario_id', usuarioId);
    if (error) return { ok: false, msg: error.message };
    return { ok: true, msg: 'Sessões ativas do usuário encerradas no banco!' };
  }
  return { ok: true, msg: 'Modo local não mantém sessões remotas.' };
}


export async function solicitarCodigoSuporteAdmin(
  sessao: SessaoAtiva,
  empresa: Empresa
): Promise<{ ok: boolean; msg: string; codigo?: string; expiraEm?: number }> {
  if (String(sessao.usuario.perfil || '').trim().toUpperCase() !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o Administrador Técnico pode solicitar acesso de suporte.' };
  }
  if (!empresa.telegram_bot_token || !empresa.telegram_chat_id) {
    return {
      ok: false,
      msg: `A empresa "${empresa.nome}" não possui Telegram configurado para enviar o código ao Dono.`
    };
  }

  const codigo = String(Math.floor(10 + Math.random() * 90));
  const expiraEm = Date.now() + 5 * 60 * 1000;

  try {
    await enviarMensagemTelegram(
      empresa,
      `🛡️ <b>Solicitação de Suporte Técnico — ${empresa.nome}</b>\n` +
        `Administrador: <b>${sessao.usuario.nome}</b>\n` +
        `🔑 <b>Código de autorização: <code>${codigo}</code></b>\n` +
        `<i>Informe este código ao suporte técnico apenas se você autorizou o acesso.</i>`
    );
  } catch (err) {
    registrarErroOperacional('dataRepository.solicitarCodigoSuporteAdmin', err, undefined, 'aviso');
    return { ok: false, msg: 'Falha ao enviar o código de autorização para o Telegram do Dono.' };
  }

  return {
    ok: true,
    codigo,
    expiraEm,
    msg: `Código de autorização enviado ao Dono de "${empresa.nome}" via Telegram!`
  };
}


export async function registrarAcessoSuporteAdmin(
  sessao: SessaoAtiva,
  empresa: Empresa
): Promise<void> {
  const detalhe = `Administrador Técnico (${sessao.usuario.username}) acessou a empresa "${empresa.nome}" (${empresa.id}) mediante autorização do Dono.`;
  const client = getTenantSupabaseClient(sessao);
  if (client) {
    try {
      await client.from('auditoria_logs').insert({
        id: gerarId('LOG'),
        empresa_id: empresa.id,
        usuario: sessao.usuario.username,
        acao: 'ACESSO_SUPORTE_AUTORIZADO',
        detalhes: detalhe,
        canal: 'WEB'
      });
    } catch (err) {
      registrarErroOperacional('dataRepository.registrarAcessoSuporteAdmin', err, undefined, 'aviso');
      // non-blocking
    }
  } else {
    const db = loadLocalDb();
    appendLocalLog(db, empresa.id, sessao.usuario.username, 'ACESSO_SUPORTE_AUTORIZADO', detalhe);
    saveLocalDb(db);
  }
}

