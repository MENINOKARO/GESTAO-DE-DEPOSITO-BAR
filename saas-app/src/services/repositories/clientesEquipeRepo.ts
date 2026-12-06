import type {
  Cliente,
  ContaReceber,
  PerfilUsuario,
  SessaoAtiva,
  Usuario
} from '../../types/domain';
import {
  formatarMoeda,
  formatarPadraoEscrita,
  gerarId,
  sha256Hex
} from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';
import {
  LocalDatabase,
  loadLocalDb,
  saveLocalDb,
  appendLocalLog
} from './localDbSeed';
import {
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  lerChaveConfigSaas,
  gravarChaveConfigSaas,
  gerarProximoIdSequencial,
  normalizarNomeClienteChave,
  normalizarTelefoneDigitos
} from './sharedRepoHelpers';

export async function validarLimiteFiadoCliente(
  sessao: SessaoAtiva,
  nomeCliente: string,
  valorNovoFiado: number,
  dbLocal?: LocalDatabase
): Promise<{ ok: boolean; msg?: string }> {
  const nomeChave = normalizarNomeClienteChave(nomeCliente);
  if (!nomeChave || !(valorNovoFiado > 0)) return { ok: true };

  const empId = sessao.unidadeAtivaId;
  let clientesLista: Cliente[] = [];
  let contasReceberLista: ContaReceber[] = [];

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const [cliRes, recRes] = await Promise.all([
      client
        .from('clientes')
        .select('id,empresa_id,nome,telefone,endereco,limite_fiado,saldo_devedor,status,observacao')
        .eq('empresa_id', empId),
      client
        .from('contas_a_receber')
        .select('id,empresa_id,data,cliente,descricao,valor,status,data_pagamento,forma_pagamento,comanda_origem')
        .eq('empresa_id', empId)
    ]);
    clientesLista = (cliRes.data || []) as Cliente[];
    contasReceberLista = (recRes.data || []) as ContaReceber[];
  } else {
    const db = dbLocal || loadLocalDb();
    clientesLista = db.clientes.filter((c) => c.empresa_id === empId);
    contasReceberLista = db.contasReceber.filter((r) => r.empresa_id === empId);
  }

  const cliente = clientesLista.find((c) => normalizarNomeClienteChave(c.nome) === nomeChave);
  if (!cliente) return { ok: true };

  if (String(cliente.status || 'ATIVO').toUpperCase() !== 'ATIVO') {
    return {
      ok: false,
      msg: `Cliente "${cliente.nome}" está BLOQUEADO e não pode comprar no Fiado.`
    };
  }

  const limite = Number(cliente.limite_fiado) || 0;
  if (limite > 0) {
    const saldoAberto = contasReceberLista
      .filter((r) => r.status !== 'PAGO' && normalizarNomeClienteChave(r.cliente) === nomeChave)
      .reduce((acc, r) => acc + (Number(r.valor) || 0), 0);

    if (saldoAberto + valorNovoFiado > limite + 0.01) {
      return {
        ok: false,
        msg: `Limite de fiado excedido para "${cliente.nome}"! Limite: ${formatarMoeda(limite)} | Em aberto: ${formatarMoeda(saldoAberto)} | Novo fiado: ${formatarMoeda(valorNovoFiado)}.`
      };
    }
  }

  return { ok: true };
}


export async function cadastrarCliente(
  sessao: SessaoAtiva,
  dados: { nome: string; telefone: string; endereco: string; limite_fiado?: number; observacao?: string }
): Promise<{ ok: boolean; msg: string; cliente?: Cliente }> {
  const empId = sessao.unidadeAtivaId;
  const nomeLimpo = dados.nome.trim();
  const telLimpo = dados.telefone.trim();
  const telDigitos = normalizarTelefoneDigitos(telLimpo);
  const nomeChave = normalizarNomeClienteChave(nomeLimpo);
  if (!nomeLimpo) return { ok: false, msg: 'Informe o nome do cliente.' };

  const clientCli = getTenantSupabaseClient(sessao);
  const cliId = await gerarProximoIdSequencial(clientCli, 'clientes', 'CLI', empId, 4);
  const novo: Cliente = {
    id: cliId,
    empresa_id: empId,
    nome: formatarPadraoEscrita(nomeLimpo),
    telefone: telLimpo,
    endereco: formatarPadraoEscrita(dados.endereco),
    limite_fiado: Math.max(0, Number(dados.limite_fiado) || 0),
    saldo_devedor: 0,
    status: 'ATIVO',
    observacao: formatarPadraoEscrita(dados.observacao || '')
  };

  if (clientCli) {
    const { data: existentes } = await clientCli
      .from('clientes')
      .select('id,nome,telefone')
      .eq('empresa_id', empId);
    for (const c of (existentes || []) as Array<{ id: string; nome: string; telefone?: string }>) {
      if (normalizarNomeClienteChave(c.nome) === nomeChave) {
        return { ok: false, msg: `Já existe um cliente cadastrado com o nome "${c.nome}".` };
      }
      if (telDigitos && normalizarTelefoneDigitos(c.telefone) === telDigitos) {
        return { ok: false, msg: `Telefone já cadastrado para o cliente "${c.nome}".` };
      }
    }

    const { error } = await clientCli.from('clientes').insert({
        id: novo.id,
        empresa_id: novo.empresa_id,
        nome: novo.nome,
        telefone: novo.telefone,
        endereco: novo.endereco,
        limite_fiado: novo.limite_fiado,
        saldo_devedor: novo.saldo_devedor,
        status: novo.status,
        observacao: novo.observacao || ''
      });
      if (error) return { ok: false, msg: error.message };
      notificarPlanilhaPosMutacao(sessao);
      return { ok: true, msg: `Cliente "${nomeLimpo}" cadastrado!`, cliente: novo };
  }

  const db = loadLocalDb();
  for (const c of db.clientes.filter((x) => x.empresa_id === empId)) {
    if (normalizarNomeClienteChave(c.nome) === nomeChave) {
      return { ok: false, msg: `Já existe um cliente cadastrado com o nome "${c.nome}".` };
    }
    if (telDigitos && normalizarTelefoneDigitos(c.telefone) === telDigitos) {
      return { ok: false, msg: `Telefone já cadastrado para o cliente "${c.nome}".` };
    }
  }

  db.clientes.unshift(novo);
  appendLocalLog(db, empId, sessao.usuario.username, 'CLIENTE_CADASTRADO', nomeLimpo);
  saveLocalDb(db);
  return { ok: true, msg: `Cliente "${nomeLimpo}" cadastrado com sucesso!`, cliente: novo };
}


export async function editarCliente(
  sessao: SessaoAtiva,
  clienteId: string,
  dados: {
    nome: string;
    telefone: string;
    endereco: string;
    limite_fiado: number;
    status: string;
    observacao?: string;
  }
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const nomeLimpo = dados.nome.trim();
  const telLimpo = dados.telefone.trim();
  const telDigitos = normalizarTelefoneDigitos(telLimpo);
  const nomeChave = normalizarNomeClienteChave(nomeLimpo);
  if (!nomeLimpo) return { ok: false, msg: 'Informe o nome do cliente.' };

  const patch = {
    nome: nomeLimpo,
    telefone: telLimpo,
    endereco: dados.endereco.trim(),
    limite_fiado: Math.max(0, Number(dados.limite_fiado) || 0),
    status: dados.status || 'ATIVO',
    observacao: (dados.observacao || '').trim()
  };

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data: existentes } = await client
      .from('clientes')
      .select('id,nome,telefone')
      .eq('empresa_id', empId);
    const listaExistentes = (existentes || []) as Array<{ id: string; nome: string; telefone?: string }>;
    const alvoAtual = listaExistentes.find((c) => c.id === clienteId);
    const nomeOriginalChave = alvoAtual ? normalizarNomeClienteChave(alvoAtual.nome) : nomeChave;

    // Registros legados duplicados com o mesmo nome do cliente atual serão mesclados/removidos ao salvar
    const idsDuplicadosLegados = new Set(
      listaExistentes
        .filter((c) => c.id !== clienteId && normalizarNomeClienteChave(c.nome) === nomeOriginalChave)
        .map((c) => c.id)
    );

    for (const c of listaExistentes) {
      if (c.id === clienteId || idsDuplicadosLegados.has(c.id)) continue;
      if (normalizarNomeClienteChave(c.nome) === nomeChave) {
        return { ok: false, msg: `Já existe outro cliente com o nome "${c.nome}".` };
      }
      if (telDigitos && normalizarTelefoneDigitos(c.telefone) === telDigitos) {
        return { ok: false, msg: `Telefone já cadastrado para o cliente "${c.nome}".` };
      }
    }

    const { error } = await client
      .from('clientes')
      .update(patch)
      .eq('id', clienteId)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };

    if (idsDuplicadosLegados.size > 0) {
      await client
        .from('clientes')
        .delete()
        .eq('empresa_id', empId)
        .in('id', Array.from(idsDuplicadosLegados));
    }

    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'CLIENTE_EDITADO',
      detalhes: `${nomeLimpo} (${clienteId})`,
      canal: 'WEB'
    });
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Cliente "${nomeLimpo}" atualizado!` };
  }

  const db = loadLocalDb();
  const alvo = db.clientes.find((c) => c.id === clienteId && c.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Cliente não encontrado.' };
  const nomeOriginalLocal = normalizarNomeClienteChave(alvo.nome);
  const idsDupLocal = new Set(
    db.clientes
      .filter((x) => x.empresa_id === empId && x.id !== clienteId && normalizarNomeClienteChave(x.nome) === nomeOriginalLocal)
      .map((x) => x.id)
  );
  for (const c of db.clientes.filter((x) => x.empresa_id === empId && x.id !== clienteId && !idsDupLocal.has(x.id))) {
    if (normalizarNomeClienteChave(c.nome) === nomeChave) {
      return { ok: false, msg: `Já existe outro cliente com o nome "${c.nome}".` };
    }
    if (telDigitos && normalizarTelefoneDigitos(c.telefone) === telDigitos) {
      return { ok: false, msg: `Telefone já cadastrado para o cliente "${c.nome}".` };
    }
  }
  if (idsDupLocal.size > 0) {
    db.clientes = db.clientes.filter((x) => !idsDupLocal.has(x.id));
  }
  Object.assign(alvo, patch);
  appendLocalLog(db, empId, sessao.usuario.username, 'CLIENTE_EDITADO', `${nomeLimpo} (${clienteId})`);
  saveLocalDb(db);
  return { ok: true, msg: `Cliente "${nomeLimpo}" atualizado!` };
}


export async function alternarStatusCliente(
  sessao: SessaoAtiva,
  cliente: Cliente
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const atualAtivo = String(cliente.status || 'ATIVO').toUpperCase() === 'ATIVO';
  const novoStatus = atualAtivo ? 'BLOQUEADO' : 'ATIVO';

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('clientes')
      .update({ status: novoStatus })
      .eq('id', cliente.id)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };

    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'CLIENTE_STATUS',
      detalhes: `${cliente.nome} -> ${novoStatus}`,
      canal: 'WEB'
    });
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Cliente "${cliente.nome}" alterado para ${novoStatus}.` };
  }

  const db = loadLocalDb();
  const alvo = db.clientes.find((c) => c.id === cliente.id && c.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Cliente não encontrado.' };
  alvo.status = novoStatus;
  appendLocalLog(db, empId, sessao.usuario.username, 'CLIENTE_STATUS', `${cliente.nome} -> ${novoStatus}`);
  saveLocalDb(db);
  return { ok: true, msg: `Cliente "${cliente.nome}" alterado para ${novoStatus}.` };
}


export async function criarUsuarioEquipe(
  sessao: SessaoAtiva,
  dados: {
    username: string;
    nome: string;
    email: string;
    perfil: PerfilUsuario;
    senha: string;
    telegram_chat_id?: string;
    whatsapp_id?: string;
  }
): Promise<{ ok: boolean; msg: string }> {
  // Regra estrita: nunca criar outro ADMIN
  if (dados.perfil === 'ADMIN') {
    return {
      ok: false,
      msg: 'Não é permitido criar novos usuários ADMIN. Existe apenas 1 administrador técnico no sistema.'
    };
  }

  const empId = sessao.unidadeAtivaId;
  const uname = dados.username.trim().toLowerCase();
  const emailLimpo = dados.email.trim().toLowerCase();
  const senhaHash = await sha256Hex(dados.senha.trim());
  const tgId = String(dados.telegram_chat_id || '').trim();
  const zapId = String(dados.whatsapp_id || '').replace(/\D/g, '').trim();
  const zapNorm = normalizarTelefoneDigitos(zapId);
  const client = getTenantSupabaseClient(sessao);

  if (client) {
    const { data: usuariosExist } = await client
      .from('usuarios')
      .select('id,username,email,nome')
      .eq('empresa_id', empId);
    for (const u of (usuariosExist || []) as Array<{ id: string; username?: string; email?: string; nome?: string }>) {
      if (String(u.username || '').trim().toLowerCase() === uname) {
        return { ok: false, msg: `Já existe um colaborador com o usuário "${u.username}".` };
      }
      if (emailLimpo && String(u.email || '').trim().toLowerCase() === emailLimpo) {
        return { ok: false, msg: `E-mail já cadastrado para o colaborador "${u.nome || u.username}".` };
      }
    }
    if (zapNorm) {
      const keyUsr = `USUARIOS_CONTATOS_${empId.toUpperCase()}`;
      const localKeyUsr = `gn360_usr_contatos_${empId}`;
      const mapa = await lerChaveConfigSaas<Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>>(
        client,
        keyUsr,
        localKeyUsr,
        {}
      );
      for (const [, c] of Object.entries(mapa)) {
        if (normalizarTelefoneDigitos(c?.whatsapp_id) === zapNorm) {
          return { ok: false, msg: 'Já existe um colaborador cadastrado com este número de WhatsApp/telefone.' };
        }
      }
    }
  } else {
    const dbCheck = loadLocalDb();
    for (const u of dbCheck.usuarios.filter((x) => x.empresa_id === empId)) {
      if (String(u.username || '').trim().toLowerCase() === uname) {
        return { ok: false, msg: `Já existe um colaborador com o usuário "${u.username}".` };
      }
      if (emailLimpo && String(u.email || '').trim().toLowerCase() === emailLimpo) {
        return { ok: false, msg: `E-mail já cadastrado para o colaborador "${u.nome || u.username}".` };
      }
      if (zapNorm && normalizarTelefoneDigitos(u.whatsapp_id) === zapNorm) {
        return { ok: false, msg: `WhatsApp/telefone já cadastrado para o colaborador "${u.nome || u.username}".` };
      }
    }
  }

  const novoUsrId = await gerarProximoIdSequencial(client, 'usuarios', 'USR', empId, 4);
  const novoUser: Usuario & { senha_hash: string } = {
    id: novoUsrId,
    empresa_id: empId,
    grupo_id: sessao.empresa.grupo_id,
    username: uname,
    nome: dados.nome.trim(),
    email: emailLimpo,
    senha_hash: senhaHash,
    perfil: dados.perfil,
    ativo: true,
    telegram_chat_id: tgId || undefined
  };

  if (client) {
    const { error } = await client.from('usuarios').insert(novoUser);
    if (error) return { ok: false, msg: error.message };
    await client
      .rpc('definir_senha_usuario', {
        p_usuario_id: novoUser.id,
        p_nova_senha: dados.senha.trim()
      })
      .then(undefined, (err) => registrarErroOperacional('dataRepository.definirSenhaUsuarioRpc', err, undefined, 'critico'));
    if (tgId || zapId) {
      try {
        const keyUsr = `USUARIOS_CONTATOS_${empId.toUpperCase()}`;
        const localKeyUsr = `gn360_usr_contatos_${empId}`;
        const mapa = await lerChaveConfigSaas<Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>>(
          client,
          keyUsr,
          localKeyUsr,
          {}
        );
        mapa[novoUser.id] = { telegram_chat_id: tgId, whatsapp_id: zapId };
        await gravarChaveConfigSaas(client, keyUsr, localKeyUsr, mapa);
      } catch (err) {
        registrarErroOperacional('dataRepository.criarUsuarioEquipe', err, undefined, 'aviso');
        // non-blocking
      }
    }
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Colaborador ${novoUser.nome} cadastrado com sucesso!` };
  }

  const db = loadLocalDb();
  const dup = db.usuarios.some((u) => u.empresa_id === empId && u.username.toLowerCase() === uname);
  if (dup) return { ok: false, msg: 'Já existe um colaborador com este usuário nesta unidade.' };

  db.usuarios.push({ ...novoUser, whatsapp_id: zapId || undefined });
  appendLocalLog(db, empId, sessao.usuario.username, 'USUARIO_CRIADO', `${novoUser.nome} (${novoUser.perfil})`);
  saveLocalDb(db);
  return { ok: true, msg: `Colaborador ${novoUser.nome} cadastrado!` };
}


export async function alternarStatusUsuario(
  sessao: SessaoAtiva,
  usuarioAlvo: Usuario
): Promise<{ ok: boolean; msg: string }> {
  const isAdmin = String(sessao.usuario.perfil || '').trim().toUpperCase() === 'ADMIN';
  if (usuarioAlvo.id === sessao.usuario.id) {
    return { ok: false, msg: 'Você não pode bloquear o seu próprio usuário.' };
  }
  if (!isAdmin && usuarioAlvo.perfil === 'ADMIN') {
    return { ok: false, msg: 'O administrador técnico único não pode ser bloqueado.' };
  }
  const novoStatus = !usuarioAlvo.ativo;
  const targetEmpId = isAdmin
    ? usuarioAlvo.empresa_id || sessao.unidadeAtivaId
    : sessao.unidadeAtivaId;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data: updatedRows, error } = await client
      .from('usuarios')
      .update({ ativo: novoStatus })
      .eq('id', usuarioAlvo.id)
      .eq('empresa_id', targetEmpId)
      .select('id');
    if (error) return { ok: false, msg: error.message };
    if (!updatedRows || updatedRows.length === 0) {
      return { ok: false, msg: 'Nenhum usuário foi atualizado. Verifique permissões ou empresa.' };
    }

    if (!novoStatus) {
      try {
        const { error: errSess } = await client
          .from('sessoes')
          .delete()
          .eq('usuario_id', usuarioAlvo.id);
        if (errSess) {
          registrarErroOperacional(
            'clientesEquipeRepo.alternarStatusUsuario.revogarSessoes',
            errSess,
            { empresaId: targetEmpId, usuarioId: usuarioAlvo.id },
            'aviso'
          );
        }
      } catch (err) {
        registrarErroOperacional(
          'clientesEquipeRepo.alternarStatusUsuario.revogarSessoes',
          err,
          { empresaId: targetEmpId, usuarioId: usuarioAlvo.id },
          'aviso'
        );
      }
    }

    try {
      await client.from('auditoria_logs').insert({
        id: gerarId('AUD'),
        empresa_id: targetEmpId,
        data_hora: new Date().toISOString(),
        usuario: sessao.usuario.username,
        acao: novoStatus ? 'USUARIO_ATIVADO' : 'USUARIO_BLOQUEADO',
        detalhes: `${usuarioAlvo.nome} (@${usuarioAlvo.username})`,
        canal: 'WEB'
      });
    } catch (err) {
      registrarErroOperacional(
        'clientesEquipeRepo.alternarStatusUsuario.auditoria',
        err,
        { empresaId: targetEmpId, usuarioId: usuarioAlvo.id },
        'aviso'
      );
    }

    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      msg: novoStatus
        ? `Usuário ${usuarioAlvo.nome} ativado.`
        : `Usuário ${usuarioAlvo.nome} bloqueado e sessões encerradas.`
    };
  }

  const db = loadLocalDb();
  const u = db.usuarios.find((x) => x.id === usuarioAlvo.id && x.empresa_id === targetEmpId);
  if (!u) {
    return { ok: false, msg: 'Nenhum usuário foi atualizado. Verifique permissões ou empresa.' };
  }
  u.ativo = novoStatus;
  appendLocalLog(
    db,
    targetEmpId,
    sessao.usuario.username,
    novoStatus ? 'USUARIO_ATIVADO' : 'USUARIO_BLOQUEADO',
    `${u.nome} (@${u.username})`
  );
  saveLocalDb(db);
  return { ok: true, msg: `Usuário ${u.nome} ${novoStatus ? 'ativado' : 'bloqueado'}.` };
}


export async function excluirUsuario(
  sessao: SessaoAtiva,
  usuarioAlvo: Usuario
): Promise<{ ok: boolean; msg: string }> {
  if (usuarioAlvo.perfil === 'ADMIN') {
    return { ok: false, msg: 'O administrador técnico único não pode ser excluído.' };
  }
  if (usuarioAlvo.id === sessao.usuario.id) {
    return { ok: false, msg: 'Você não pode excluir seu próprio usuário logado.' };
  }
  const empId = sessao.unidadeAtivaId;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('usuarios')
      .delete()
      .eq('id', usuarioAlvo.id)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Membro "${usuarioAlvo.nome}" excluído da equipe.` };
  }

  const db = loadLocalDb();
  db.usuarios = db.usuarios.filter((x) => !(x.id === usuarioAlvo.id && x.empresa_id === empId));
  saveLocalDb(db);
  return { ok: true, msg: `Membro "${usuarioAlvo.nome}" excluído da equipe.` };
}


export async function editarUsuarioEquipe(
  sessao: SessaoAtiva,
  usuarioAlvo: Usuario,
  dados: {
    username?: string;
    nome: string;
    email: string;
    perfil: PerfilUsuario;
    novaSenha?: string;
    ativo?: boolean;
    telegram_chat_id?: string;
    whatsapp_id?: string;
  }
): Promise<{ ok: boolean; msg: string }> {
  if (usuarioAlvo.perfil === 'ADMIN') {
    return { ok: false, msg: 'O administrador técnico único não pode ser rebaixado ou alterado aqui.' };
  }
  if (dados.perfil === 'ADMIN') {
    return { ok: false, msg: 'Não é permitido promover usuários para ADMIN.' };
  }

  const empId = sessao.unidadeAtivaId;
  const emailLimpo = dados.email.trim().toLowerCase();
  const tgId = String(dados.telegram_chat_id ?? usuarioAlvo.telegram_chat_id ?? '').trim();
  const zapId = String(dados.whatsapp_id ?? usuarioAlvo.whatsapp_id ?? '').replace(/\D/g, '').trim();
  const zapNorm = normalizarTelefoneDigitos(zapId);
  const patch: Record<string, unknown> = {
    nome: dados.nome.trim(),
    email: emailLimpo,
    perfil: dados.perfil,
    telegram_chat_id: tgId || null
  };
  if (dados.username && dados.username.trim()) {
    const uname = dados.username
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    if (uname === 'admin' || uname === 'administrador') {
      return { ok: false, msg: 'O login "admin" é reservado ao administrador técnico.' };
    }
    if (uname) patch.username = uname;
  }
  if (dados.ativo !== undefined) {
    patch.ativo = dados.ativo;
  }
  if (dados.novaSenha && dados.novaSenha.trim().length >= 4) {
    patch.senha_hash = await sha256Hex(dados.novaSenha.trim());
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data: usuariosExist } = await client
      .from('usuarios')
      .select('id,username,email,nome')
      .eq('empresa_id', empId);
    for (const u of (usuariosExist || []) as Array<{ id: string; username?: string; email?: string; nome?: string }>) {
      if (u.id === usuarioAlvo.id) continue;
      if (patch.username && String(u.username || '').trim().toLowerCase() === String(patch.username)) {
        return { ok: false, msg: `Já existe outro colaborador com o usuário "${u.username}".` };
      }
      if (emailLimpo && String(u.email || '').trim().toLowerCase() === emailLimpo) {
        return { ok: false, msg: `E-mail já cadastrado para o colaborador "${u.nome || u.username}".` };
      }
    }
    if (zapNorm) {
      const keyUsr = `USUARIOS_CONTATOS_${empId.toUpperCase()}`;
      const localKeyUsr = `gn360_usr_contatos_${empId}`;
      const mapa = await lerChaveConfigSaas<Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>>(
        client,
        keyUsr,
        localKeyUsr,
        {}
      );
      for (const [idUsr, c] of Object.entries(mapa)) {
        if (idUsr !== usuarioAlvo.id && normalizarTelefoneDigitos(c?.whatsapp_id) === zapNorm) {
          return { ok: false, msg: 'Já existe outro colaborador cadastrado com este número de WhatsApp/telefone.' };
        }
      }
    }
    const { error } = await client
      .from('usuarios')
      .update(patch)
      .eq('id', usuarioAlvo.id)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };
    try {
      const keyUsr = `USUARIOS_CONTATOS_${empId.toUpperCase()}`;
      const localKeyUsr = `gn360_usr_contatos_${empId}`;
      const mapa = await lerChaveConfigSaas<Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>>(
        client,
        keyUsr,
        localKeyUsr,
        {}
      );
      mapa[usuarioAlvo.id] = { telegram_chat_id: tgId, whatsapp_id: zapId };
      await gravarChaveConfigSaas(client, keyUsr, localKeyUsr, mapa);
    } catch (err) {
      registrarErroOperacional('dataRepository.editarUsuarioEquipe', err, undefined, 'aviso');
      // non-blocking
    }
    if (dados.novaSenha && dados.novaSenha.trim().length >= 4) {
      await client
        .rpc('definir_senha_usuario', {
          p_usuario_id: usuarioAlvo.id,
          p_nova_senha: dados.novaSenha.trim()
        })
        .then(undefined, (err) => registrarErroOperacional('dataRepository.definirSenhaUsuarioRpc', err, undefined, 'critico'));
    }
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Dados de ${dados.nome} atualizados!` };
  }

  const db = loadLocalDb();
  const u = db.usuarios.find((x) => x.id === usuarioAlvo.id && x.empresa_id === empId);
  if (u) {
    if (patch.username) u.username = String(patch.username);
    u.nome = dados.nome.trim();
    u.email = dados.email.trim().toLowerCase();
    u.perfil = dados.perfil;
    u.telegram_chat_id = tgId || undefined;
    u.whatsapp_id = zapId || undefined;
    if (dados.ativo !== undefined) u.ativo = dados.ativo;
    if (patch.senha_hash) u.senha_hash = String(patch.senha_hash);
    saveLocalDb(db);
  }
  return { ok: true, msg: `Colaborador ${dados.nome} atualizado!` };
}

