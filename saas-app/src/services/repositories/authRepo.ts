import type {
  ConfigMasterSaas,
  Empresa,
  PainelSnapshot,
  SessaoAtiva,
  UnidadeResumo,
  Usuario
} from '../../types/domain';
import {
  formatarDataBr,
  gerarId,
  sha256Hex
} from '../../utils/formatters';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  setSupabaseTenantHeaders
} from '../supabaseClient';
import { enviarMensagemTelegram } from '../telegramService';
import { registrarErroOperacional } from '../loggerService';
import {
  loadLocalDb,
  saveLocalDb,
  appendLocalLog
} from './localDbSeed';
import {
  getTenantSupabaseClient,
  buildUnidadesResumo,
  lerChaveConfigSaas,
  gravarChaveConfigSaas,
  SESSION_LOCAL_KEY,
  SESSION_IDLE_TIMEOUT_MS,
  LAST_ACTIVITY_STORAGE_KEY,
  registrarAtividadeUsuarioLocal,
  sessaoExpirouPorInatividade,
  salvarSessaoLocal,
  recuperarSessaoLocal,
  limparSessaoLocal
} from './sharedRepoHelpers';
export {
  SESSION_LOCAL_KEY,
  SESSION_IDLE_TIMEOUT_MS,
  LAST_ACTIVITY_STORAGE_KEY,
  registrarAtividadeUsuarioLocal,
  sessaoExpirouPorInatividade,
  salvarSessaoLocal,
  recuperarSessaoLocal,
  limparSessaoLocal
};
import {
  registrarIndicacaoEmpresa
} from './indicacoesSaasRepo';
import {
  MASTER_SAAS_CFG_KEY,
  DEFAULT_CONFIG_MASTER_SAAS,
  notificarAdminSaasTelegram
} from './configMasterRepo';

export async function verificarSetupInicial(
  empresaIdOpcional?: string
): Promise<{ precisaSetupDono: boolean; empresaId: string; nomeEmpresa: string }> {
  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client.rpc('rpc_verificar_setup_inicial', {
          p_empresa_id: empresaIdOpcional || null
        });
        if (!error && data) {
          const payload = data as {
            precisa_setup_dono?: boolean;
            empresa_id?: string;
            nome_empresa?: string;
          };
          return {
            precisaSetupDono: Boolean(payload.precisa_setup_dono),
            empresaId: payload.empresa_id || '',
            nomeEmpresa: payload.nome_empresa || ''
          };
        }
      } catch (err) {
        registrarErroOperacional('dataRepository.verificarSetupInicial', err, undefined, 'aviso');
        // fallback local abaixo
      }
    }
  }

  const db = loadLocalDb();
  const target = empresaIdOpcional
    ? db.empresas.find((e) => e.id === empresaIdOpcional)
    : db.empresas.find((e) => !e.setup_concluido) || db.empresas[0];

  if (!target) {
    return { precisaSetupDono: false, empresaId: '', nomeEmpresa: '' };
  }

  const temDono = db.usuarios.some(
    (u) => u.empresa_id === target.id && u.perfil === 'DONO' && u.ativo
  );

  return {
    precisaSetupDono: !target.setup_concluido && !temDono,
    empresaId: target.id,
    nomeEmpresa: target.nome
  };
}


export async function autenticarUsuario(
  login: string,
  senha: string,
  lembrar: boolean
): Promise<{ ok: boolean; msg?: string; sessao?: SessaoAtiva }> {
  const loginNorm = login.trim().toLowerCase();
  const loginSemAcento = loginNorm
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._@-]/g, '');
  const senhaLimpa = senha.trim();
  if (!loginNorm || !senhaLimpa) {
    return { ok: false, msg: 'Informe usuário e senha.' };
  }

  const senhaHash = await sha256Hex(senhaLimpa);

  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    if (client) {
      try {
        const chamarAuthRpc = async (loginCandidate: string) => {
          const { data, error } = await client.rpc('autenticar_usuario', {
            p_login: loginCandidate,
            p_senha: senhaLimpa,
            p_empresa_id: null
          });
          if (error && (error.code === 'PGRST202' || /autenticar_usuario/i.test(error.message))) {
            return client.rpc('rpc_autenticar_usuario', {
              p_login: loginCandidate,
              p_senha_hash: senhaHash,
              p_empresa_id: null
            });
          }
          return { data, error };
        };

        let { data, error } = await chamarAuthRpc(loginNorm);

        let res = (!error && data ? data : null) as {
          ok: boolean;
          msg?: string;
          erro?: string;
          token?: string;
          usuario?: Usuario;
          empresa?: Empresa;
          unidades?: Array<UnidadeResumo & { eh_matriz?: boolean }>;
        } | null;

        // Se o colaborador digitou com acento (ex: "joão" ou "Menino Karo") e o username está normalizado ("joao" / "meninokaro")
        if ((!res || !res.ok) && loginSemAcento && loginSemAcento !== loginNorm) {
          const retry = await chamarAuthRpc(loginSemAcento);
          if (!retry.error && retry.data) {
            res = retry.data as typeof res;
            error = retry.error;
          }
        }

        if (!error && res) {
          if (!res.ok || !res.token || !res.usuario || !res.empresa) {
            return { ok: false, msg: res.msg || res.erro || 'Usuário ou senha incorretos.' };
          }

          const unidadesNorm: UnidadeResumo[] = (res.unidades || []).map((u) => ({
            id: u.id,
            nome: u.nome,
            tipo: u.tipo,
            grupo_id: u.grupo_id,
            ehMatriz: Boolean(u.ehMatriz ?? u.eh_matriz ?? u.tipo === 'MATRIZ')
          }));

          const sessao: SessaoAtiva = {
            token: res.token,
            usuario: res.usuario,
            empresa: res.empresa,
            unidades: unidadesNorm,
            unidadeAtivaId: res.empresa.id,
            modoBanco: 'SUPABASE'
          };
          setSupabaseTenantHeaders(sessao.token, sessao.unidadeAtivaId);
          salvarSessaoLocal(sessao, lembrar);
          return { ok: true, sessao };
        }
      } catch (err) {
        return {
          ok: false,
          msg: err instanceof Error ? err.message : 'Erro ao conectar no Supabase.'
        };
      }
    }
  }

  // Modo Local-First persistente
  const db = loadLocalDb();
  const user = db.usuarios.find(
    (u) => u.username.toLowerCase() === loginNorm || u.email.toLowerCase() === loginNorm
  );
  if (!user) {
    return { ok: false, msg: 'Usuário ou senha incorretos.' };
  }
  if (!user.ativo) {
    return { ok: false, msg: 'Este usuário está inativo ou bloqueado.' };
  }
  if (user.senha_hash !== senhaHash && user.senha_hash !== senhaLimpa) {
    return { ok: false, msg: 'Usuário ou senha incorretos.' };
  }

  const emp = db.empresas.find((e) => e.id === user.empresa_id) || db.empresas[0];
  user.ultimo_acesso = new Date().toISOString();
  saveLocalDb(db);

  const sessao: SessaoAtiva = {
    token: gerarId('LOC'),
    usuario: { ...user, senha_hash: undefined },
    empresa: emp,
    unidades: buildUnidadesResumo(db.empresas, user),
    unidadeAtivaId: emp.id,
    modoBanco: 'LOCAL'
  };
  salvarSessaoLocal(sessao, lembrar);
  return { ok: true, sessao };
}


export async function concluirSetupBoasVindas(payload: {
  empresaId: string;
  nomeEmpresa: string;
  usernameDono: string;
  emailDono: string;
  senhaDono: string;
}): Promise<{ ok: boolean; msg?: string; sessao?: SessaoAtiva }> {
  const uname = payload.usernameDono.trim().toLowerCase();
  if (uname === 'admin' || uname === 'administrador') {
    return { ok: false, msg: 'Este usuário é reservado ao sistema. Escolha outro login para o Dono.' };
  }
  if (!payload.nomeEmpresa.trim() || !uname || payload.senhaDono.length < 4) {
    return { ok: false, msg: 'Preencha nome da empresa, usuário do Dono e senha (mínimo 4 caracteres).' };
  }

  const senhaHash = await sha256Hex(payload.senhaDono.trim());

  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    if (client) {
      const { data, error } = await client.rpc('rpc_concluir_setup_nova_empresa', {
        p_empresa_id: payload.empresaId,
        p_nome_empresa: payload.nomeEmpresa.trim(),
        p_username_dono: uname,
        p_email_dono: payload.emailDono.trim().toLowerCase(),
        p_senha_hash: senhaHash
      });
      if (error) return { ok: false, msg: error.message };
      const res = data as {
        ok: boolean;
        msg?: string;
        token?: string;
        usuario?: Usuario;
        empresa?: Empresa;
        unidades?: UnidadeResumo[];
      };
      if (!res.ok || !res.token || !res.usuario || !res.empresa) {
        return { ok: false, msg: res.msg || 'Erro no cadastro inicial.' };
      }
      await client
        .rpc('definir_senha_usuario', {
          p_usuario_id: res.usuario.id,
          p_nova_senha: payload.senhaDono.trim()
        })
        .then(undefined, (err) => registrarErroOperacional('dataRepository.definirSenhaUsuarioRpc', err, undefined, 'critico'));
      const sessao: SessaoAtiva = {
        token: res.token,
        usuario: res.usuario,
        empresa: res.empresa,
        unidades: res.unidades || [],
        unidadeAtivaId: res.empresa.id,
        modoBanco: 'SUPABASE'
      };
      setSupabaseTenantHeaders(sessao.token, sessao.unidadeAtivaId);
      salvarSessaoLocal(sessao, true);
      return { ok: true, sessao };
    }
  }

  const db = loadLocalDb();
  const emp = db.empresas.find((e) => e.id === payload.empresaId);
  if (!emp) return { ok: false, msg: 'Empresa não encontrada.' };

  emp.nome = payload.nomeEmpresa.trim();
  emp.dono_nome = payload.usernameDono.trim();
  emp.setup_concluido = true;

  const novoDono: Usuario = {
    id: gerarId('USR'),
    empresa_id: emp.id,
    grupo_id: emp.grupo_id,
    username: uname,
    nome: payload.usernameDono.trim(),
    email: payload.emailDono.trim().toLowerCase(),
    senha_hash: senhaHash,
    perfil: 'DONO',
    ativo: true,
    ultimo_acesso: new Date().toISOString()
  };
  db.usuarios.push(novoDono);
  appendLocalLog(db, emp.id, uname, 'SETUP_INICIAL_DONO', `Empresa ${emp.nome} ativada.`);
  saveLocalDb(db);

  return autenticarUsuario(uname, payload.senhaDono.trim(), true);
}


export async function cadastrarNovaEmpresaTrial(payload: {
  nomeEmpresa: string;
  usernameDono: string;
  emailDono: string;
  senhaDono: string;
  telefone?: string;
  codigoIndicacao?: string;
}): Promise<{ ok: boolean; msg?: string; sessao?: SessaoAtiva }> {
  const nomeEmp = payload.nomeEmpresa.trim();
  const uname = payload.usernameDono.trim().toLowerCase();
  const senhaLimpa = payload.senhaDono.trim();
  if (uname === 'admin' || uname === 'administrador') {
    return { ok: false, msg: 'Este usuário é reservado ao sistema. Escolha outro login.' };
  }
  if (!nomeEmp || !uname || senhaLimpa.length < 4) {
    return { ok: false, msg: 'Preencha nome da empresa, usuário e senha (mínimo 4 caracteres).' };
  }

  const senhaHash = await sha256Hex(senhaLimpa);
  const empId = gerarId('EMP');
  const grpId = gerarId('GRP');
  const usrId = gerarId('USR');
  const validoAteTrial = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    if (client) {
      const { data: rpcData, error: rpcErr } = await client.rpc('rpc_cadastrar_empresa_trial', {
        p_empresa_id: empId,
        p_grupo_id: grpId,
        p_usuario_id: usrId,
        p_nome_empresa: nomeEmp,
        p_username_dono: payload.usernameDono.trim(),
        p_email_dono: payload.emailDono.trim().toLowerCase(),
        p_telefone: payload.telefone?.trim() || '',
        p_senha_hash: senhaHash,
        p_valido_ate: validoAteTrial
      });
      if (rpcErr) {
        return {
          ok: false,
          msg: rpcErr.message.includes('rpc_cadastrar_empresa_trial')
            ? 'Execute o SQL saas-app/supabase/migration_p0_rpcs.sql no Supabase SQL Editor para liberar o auto-cadastro.'
            : rpcErr.message
        };
      }
      const resRpc = rpcData as { ok?: boolean; msg?: string } | null;
      if (!resRpc?.ok) {
        return { ok: false, msg: resRpc?.msg || 'Não foi possível criar a empresa.' };
      }

      const cfg = await lerChaveConfigSaas<ConfigMasterSaas>(
        client,
        'SAAS_MASTER_CONFIG',
        MASTER_SAAS_CFG_KEY,
        DEFAULT_CONFIG_MASTER_SAAS
      );
      void notificarAdminSaasTelegram(
        cfg,
        `🆕 <b>Nova Empresa Cadastrada (Trial 7 dias)!</b>\nEmpresa: <b>${nomeEmp}</b>\nDono: <code>${uname}</code>\nVálido até: ${formatarDataBr(validoAteTrial)}`
      );

      if (payload.codigoIndicacao?.trim()) {
        await registrarIndicacaoEmpresa(client, empId, payload.codigoIndicacao);
      }

      try {
        localStorage.setItem(`gn360_boas_vindas_${empId}`, '1');
      } catch (err) {
        registrarErroOperacional('dataRepository.cadastrarNovaEmpresaTrial', err, undefined, 'aviso');
        // ignore
      }
      return autenticarUsuario(uname, senhaLimpa, true);
    }
  }

  const db = loadLocalDb();
  if (db.usuarios.some((u) => u.username.toLowerCase() === uname)) {
    return { ok: false, msg: `O usuário "${uname}" já está em uso. Escolha outro.` };
  }
  db.empresas.push({
    id: empId,
    grupo_id: grpId,
    tipo: 'MATRIZ',
    nome: nomeEmp,
    dono_nome: payload.usernameDono.trim(),
    cnpj: '',
    telefone: payload.telefone?.trim() || '',
    cidade: '',
    chave_pix: '',
    drive_folder_id: '',
    planilha_espelho_id: '',
    plano: 'PRO',
    status_assinatura: 'TRIAL',
    valido_ate: validoAteTrial,
    setup_concluido: true
  });
  db.usuarios.push({
    id: usrId,
    empresa_id: empId,
    grupo_id: grpId,
    username: uname,
    nome: payload.usernameDono.trim(),
    email: payload.emailDono.trim().toLowerCase(),
    senha_hash: senhaHash,
    perfil: 'DONO',
    ativo: true,
    ultimo_acesso: new Date().toISOString()
  });
  saveLocalDb(db);
  if (payload.codigoIndicacao?.trim()) {
    await registrarIndicacaoEmpresa(null, empId, payload.codigoIndicacao);
  }
  return autenticarUsuario(uname, senhaLimpa, true);
}


export async function solicitarRecuperacaoSenha(
  identificadorBruto: string
): Promise<{ ok: boolean; msg: string }> {
  const ident = identificadorBruto.trim().toLowerCase();
  if (!ident) return { ok: false, msg: 'Informe seu usuário ou e-mail.' };

  const codigo = String(Math.floor(100000 + Math.random() * 900000));
  const client = isSupabaseConfigured() ? getSupabaseClient() : null;

  if (client) {
    const { data: rpcData, error: rpcErr } = await client.rpc('rpc_solicitar_codigo_recuperacao', {
      p_identificador: ident,
      p_codigo: codigo
    });
    if (rpcErr) return { ok: false, msg: rpcErr.message };
    const info = rpcData as {
      ok?: boolean;
      msg?: string;
      username?: string;
      email?: string;
      perfil?: string;
      telegram_bot_token?: string;
      telegram_chat_id?: string;
    } | null;
    if (!info?.ok) {
      return { ok: false, msg: info?.msg || 'Usuário ou e-mail não encontrado.' };
    }

    let enviouEmail = false;
    let enviouTelegram = false;

    if (info.email && info.email.includes('@')) {
      try {
        const { data: emailRes } = await client.functions.invoke('enviar-email', {
          body: {
            to: info.email,
            subject: 'Código de Recuperação — MK Gestão de Negócios 360°',
            html: `<div style="font-family:Arial,sans-serif;padding:16px"><h2>MK Gestão de Negócios 360°</h2><p>Olá <strong>${info.username}</strong>,</p><p>Seu código para redefinir a senha é:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px;color:#3b82f6">${codigo}</p><p>Válido por 10 minutos.</p></div>`
          }
        });
        if ((emailRes as { ok?: boolean } | null)?.ok) enviouEmail = true;
      } catch (err) {
        registrarErroOperacional('dataRepository.solicitarRecuperacaoSenha', err, undefined, 'aviso');
        // fallback para Telegram se Edge Function ainda não estiver publicada
      }
    }

    let botToken = info.telegram_bot_token || '';
    let chatId = info.telegram_chat_id || '';
    if ((!botToken || !chatId) && String(info.perfil || '').toUpperCase() === 'ADMIN') {
      const cfg = await lerChaveConfigSaas<ConfigMasterSaas>(
        client,
        'SAAS_MASTER_CONFIG',
        MASTER_SAAS_CFG_KEY,
        DEFAULT_CONFIG_MASTER_SAAS
      );
      botToken = cfg.telegram_bot_token_admin || '';
      chatId = cfg.telegram_chat_id_admin || '';
    }

    if (botToken.trim() && chatId.trim()) {
      const telRes = await enviarMensagemTelegram(
        {
          nome: 'MK Gestão 360°',
          telegram_bot_token: botToken,
          telegram_chat_id: chatId
        } as Empresa,
        `🔐 <b>Recuperação de Senha — MK Gestão 360°</b>\nUsuário: <code>${info.username}</code>\nCódigo de verificação: <b>${codigo}</b>\n\nVálido por 10 minutos.`
      );
      enviouTelegram = telRes.ok;
    }

    if (!enviouEmail && !enviouTelegram) {
      return {
        ok: false,
        msg: 'Nenhum e-mail (Resend) ou Telegram configurado para receber o código. Contate o Dono ou Administrador.'
      };
    }

    const canais = [enviouEmail ? 'E-mail' : '', enviouTelegram ? 'Telegram' : ''].filter(Boolean).join(' e ');
    return { ok: true, msg: `Código de 6 dígitos enviado via ${canais}!` };
  }

  const db = loadLocalDb();
  const usuario =
    db.usuarios.find(
      (u) => u.username.toLowerCase() === ident || String(u.email || '').toLowerCase() === ident
    ) || null;
  if (!usuario) return { ok: false, msg: 'Usuário ou e-mail não encontrado.' };
  const emp = db.empresas.find((e) => e.id === usuario.empresa_id);
  const botToken = emp?.telegram_bot_token || '';
  const chatId = emp?.telegram_chat_id || '';
  if (!botToken.trim() || !chatId.trim()) {
    return {
      ok: false,
      msg: 'Telegram da empresa não configurado. Peça ao Dono ou Administrador para redefinir sua senha.'
    };
  }
  await gravarChaveConfigSaas(null, `PWD_RESET_${usuario.id}`, `pwd_reset_${usuario.id}`, {
    userId: usuario.id,
    codigo,
    expiraEm: Date.now() + 10 * 60 * 1000
  });
  const telRes = await enviarMensagemTelegram(
    { nome: 'MK Gestão 360°', telegram_bot_token: botToken, telegram_chat_id: chatId } as Empresa,
    `🔐 <b>Recuperação de Senha — MK Gestão 360°</b>\nUsuário: <code>${usuario.username}</code>\nCódigo: <b>${codigo}</b>`
  );
  return telRes.ok
    ? { ok: true, msg: 'Código de 6 dígitos enviado para o Telegram cadastrado!' }
    : { ok: false, msg: 'Falha ao enviar código pelo Telegram.' };
}


export async function redefinirSenhaComCodigo(
  identificadorBruto: string,
  codigoBruto: string,
  novaSenhaBruta: string
): Promise<{ ok: boolean; msg: string }> {
  const ident = identificadorBruto.trim().toLowerCase();
  const codigo = codigoBruto.trim();
  const novaSenha = novaSenhaBruta.trim();
  if (!ident || !codigo) return { ok: false, msg: 'Informe usuário/e-mail e o código recebido.' };
  if (novaSenha.length < 4) return { ok: false, msg: 'A nova senha deve ter pelo menos 4 caracteres.' };

  const novoHash = await sha256Hex(novaSenha);
  const client = isSupabaseConfigured() ? getSupabaseClient() : null;

  if (client) {
    const { data, error } = await client.rpc('rpc_redefinir_senha_com_codigo', {
      p_identificador: ident,
      p_codigo: codigo,
      p_nova_senha_hash: novoHash
    });
    if (error) return { ok: false, msg: error.message };
    const res = data as { ok?: boolean; msg?: string } | null;
    return {
      ok: Boolean(res?.ok),
      msg: res?.msg || 'Não foi possível redefinir a senha.'
    };
  }

  const db = loadLocalDb();
  const u = db.usuarios.find(
    (x) => x.username.toLowerCase() === ident || String(x.email || '').toLowerCase() === ident
  );
  if (!u) return { ok: false, msg: 'Usuário não encontrado.' };

  const salvo = await lerChaveConfigSaas<{ userId?: string; codigo?: string; expiraEm?: number } | null>(
    null,
    `PWD_RESET_${u.id}`,
    `pwd_reset_${u.id}`,
    null
  );
  if (!salvo || salvo.codigo !== codigo || !salvo.expiraEm || Date.now() > salvo.expiraEm) {
    return { ok: false, msg: 'Código inválido ou expirado. Solicite um novo código.' };
  }

  u.senha_hash = novoHash;
  saveLocalDb(db);
  await gravarChaveConfigSaas(null, `PWD_RESET_${u.id}`, `pwd_reset_${u.id}`, null);
  return { ok: true, msg: 'Senha redefinida com sucesso! Já pode acessar com a nova senha.' };
}

// ====================================================================
// 2. SNAPSHOT COMPLETO DO PAINEL (KPIS + MÓDULOS)
// ====================================================================


export async function registrarLogoutOperadorSemConferencia(
  sessao: SessaoAtiva,
  snapshot: PainelSnapshot | null
): Promise<void> {
  const empId = sessao.unidadeAtivaId;
  const hojeYmd = new Date().toISOString().slice(0, 10);
  const empAlvo = snapshot?.empresa || sessao.empresa;

  const logsDisponiveis = snapshot?.logs || loadLocalDb().logs.filter((l) => l.empresa_id === empId);
  const fezConferenciaHoje = logsDisponiveis.some(
    (lg) =>
      lg.acao === 'CONFERENCIA_CAIXA' &&
      String(lg.usuario || '').toLowerCase() === sessao.usuario.username.toLowerCase() &&
      String(lg.data_hora || '').startsWith(hojeYmd)
  );

  if (fezConferenciaHoje) return;

  const detalhe = `Operador "${sessao.usuario.nome}" (${sessao.usuario.username}) encerrou sessão sem registro de conferência de caixa em ${formatarDataBr(hojeYmd)}.`;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'LOGOUT_SEM_CONFERENCIA',
      detalhes: detalhe,
      canal: 'WEB'
    });
  } else {
    const db = loadLocalDb();
    appendLocalLog(db, empId, sessao.usuario.username, 'LOGOUT_SEM_CONFERENCIA', detalhe);
    saveLocalDb(db);
  }

  if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
    void enviarMensagemTelegram(
      empAlvo,
      `⚠️ <b>Alerta de Turno — ${empAlvo.nome}</b>\n${detalhe}`
    );
  }
}

export async function revogarSessaoAtual(sessao: SessaoAtiva | null): Promise<void> {
  if (!sessao || sessao.modoBanco !== 'SUPABASE' || !sessao.token || !isSupabaseConfigured()) return;
  const client = getTenantSupabaseClient(sessao);
  if (!client) return;
  try {
    const { error } = await client.rpc('revogar_sessao_usuario', { p_token: sessao.token });
    if (error) {
      registrarErroOperacional(
        'authRepo.revogarSessaoAtual',
        error,
        { empresaId: sessao.unidadeAtivaId },
        'aviso'
      );
    }
  } catch (err) {
    registrarErroOperacional(
      'authRepo.revogarSessaoAtual',
      err,
      { empresaId: sessao.unidadeAtivaId },
      'aviso'
    );
  }
}

export async function renovarAtividadeSessaoServidor(
  sessao: SessaoAtiva | null
): Promise<{ ok: boolean; expirada?: boolean }> {
  if (!sessao || sessao.modoBanco !== 'SUPABASE' || !sessao.token || !isSupabaseConfigured()) {
    return { ok: true, expirada: false };
  }
  const client = getTenantSupabaseClient(sessao);
  if (!client) return { ok: true, expirada: false };
  try {
    const { data, error } = await client.rpc('renovar_sessao_atividade', { p_token: sessao.token });
    if (error) {
      registrarErroOperacional(
        'authRepo.renovarAtividadeSessaoServidor',
        error,
        { empresaId: sessao.unidadeAtivaId },
        'aviso'
      );
      return { ok: false };
    }
    const payload = (data || {}) as { ok?: boolean; expirada?: boolean };
    return {
      ok: Boolean(payload.ok),
      expirada: Boolean(payload.expirada)
    };
  } catch (err) {
    registrarErroOperacional(
      'authRepo.renovarAtividadeSessaoServidor',
      err,
      { empresaId: sessao.unidadeAtivaId },
      'aviso'
    );
    return { ok: false };
  }
}

// ====================================================================
// 13. PAINEL MASTER SAAS (EXCLUSIVO ADMIN — LICENÇAS, USUÁRIOS, CHAVES)
// ====================================================================

