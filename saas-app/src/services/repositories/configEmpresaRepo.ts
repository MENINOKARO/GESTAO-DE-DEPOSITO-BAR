import type {
  ConfigsSistemaExtras,
  Empresa,
  SessaoAtiva,
  UnidadeResumo
} from '../../types/domain';
import {
  gerarId
} from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';
import {
  loadLocalDb,
  saveLocalDb
} from './localDbSeed';
import {
  registrarWebappUrlEmpresa,
  salvarConfigsExtrasLocal,
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  buildUnidadesResumo,
  lerChaveConfigSaas,
  gravarChaveConfigSaas
} from './sharedRepoHelpers';

export async function salvarConfiguracoesEmpresa(
  sessao: SessaoAtiva,
  dados: Partial<Empresa>,
  extras?: Partial<ConfigsSistemaExtras>
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  if (extras) {
    salvarConfigsExtrasLocal(empId, extras);
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const planilhaMatch = extras?.spreadsheetUrl?.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const driveMatch = extras?.driveUrl?.match(/\/folders\/([a-zA-Z0-9-_]+)/);
    const patchEmp: Record<string, unknown> = {
      nome: dados.nome,
      dono_nome: dados.dono_nome,
      cnpj: dados.cnpj,
      telefone: dados.telefone,
      cidade: dados.cidade,
      chave_pix: dados.chave_pix,
      telegram_bot_token: dados.telegram_bot_token,
      telegram_chat_id: dados.telegram_chat_id,
      updated_at: new Date().toISOString()
    };
    if (extras?.spreadsheetUrl !== undefined) {
      if (!extras.spreadsheetUrl.trim()) {
        patchEmp.planilha_espelho_id = '';
      } else if (planilhaMatch?.[1]) {
        patchEmp.planilha_espelho_id = planilhaMatch[1];
      }
    }
    if (extras?.driveUrl !== undefined) {
      if (!extras.driveUrl.trim()) {
        patchEmp.drive_folder_id = '';
      } else if (driveMatch?.[1]) {
        patchEmp.drive_folder_id = driveMatch[1];
      }
    }

    const { error } = await client
      .from('empresas')
      .update(patchEmp)
      .eq('id', empId);
    if (error) return { ok: false, msg: error.message };

    if (
      extras &&
      (extras.taxaDeliveryPadrao !== undefined ||
        extras.logoUrl !== undefined ||
        extras.descontoMaximoDinheiroPct !== undefined)
    ) {
      try {
        const agoraIsoEmp = new Date().toISOString();
        const rowsEmpCfg: Array<{ chave: string; valor: string; updated_at: string }> = [];
        if (extras.taxaDeliveryPadrao !== undefined) {
          rowsEmpCfg.push({
            chave: `TAXA_DELIVERY_PADRAO_${empId.toUpperCase()}`,
            valor: String(Number(extras.taxaDeliveryPadrao) || 0),
            updated_at: agoraIsoEmp
          });
        }
        if (extras.descontoMaximoDinheiroPct !== undefined) {
          rowsEmpCfg.push({
            chave: `DESCONTO_MAX_DINHEIRO_${empId.toUpperCase()}`,
            valor: String(Number(extras.descontoMaximoDinheiroPct) || 0),
            updated_at: agoraIsoEmp
          });
        }
        if (extras.logoUrl !== undefined) {
          rowsEmpCfg.push({
            chave: `EMPRESA_LOGO_${empId.toUpperCase()}`,
            valor: String(extras.logoUrl || ''),
            updated_at: agoraIsoEmp
          });
        }
        if (rowsEmpCfg.length > 0) {
          await client.from('config').upsert(rowsEmpCfg, { onConflict: 'chave' });
        }
      } catch (err) {
        registrarErroOperacional('dataRepository.salvarConfiguracoesEmpresa', err, undefined, 'aviso');
        // non-blocking
      }
    }

    if (empId === 'EMP-MATRIZ-DEFAULT' || sessao.empresa.tipo === 'MATRIZ') {
      try {
        const agoraIso = new Date().toISOString();
        const rowsCfg: Array<{ chave: string; valor: string; updated_at: string }> = [
          { chave: 'NOME_DEPOSITO', valor: String(dados.nome || ''), updated_at: agoraIso },
          { chave: 'DONO', valor: String(dados.dono_nome || ''), updated_at: agoraIso },
          { chave: 'CNPJ', valor: String(dados.cnpj || ''), updated_at: agoraIso },
          { chave: 'TELEFONE', valor: String(dados.telefone || ''), updated_at: agoraIso },
          { chave: 'CIDADE', valor: String(dados.cidade || ''), updated_at: agoraIso },
          { chave: 'CHAVE_PIX', valor: String(dados.chave_pix || ''), updated_at: agoraIso },
          { chave: 'TELEGRAM_BOT_TOKEN', valor: String(dados.telegram_bot_token || ''), updated_at: agoraIso },
          { chave: 'TELEGRAM_DONO_CHAT_ID', valor: String(dados.telegram_chat_id || ''), updated_at: agoraIso }
        ];
        if (extras?.taxaDeliveryPadrao !== undefined) {
          rowsCfg.push({
            chave: 'TAXA_DELIVERY_PADRAO',
            valor: String(Number(extras.taxaDeliveryPadrao) || 0),
            updated_at: agoraIso
          });
        }
        if (extras?.logoUrl !== undefined) {
          rowsCfg.push({
            chave: 'LOGO_EMPRESA',
            valor: String(extras.logoUrl || ''),
            updated_at: agoraIso
          });
        }
        if (extras) {
          if (extras.driveUrl !== undefined) {
            rowsCfg.push({ chave: 'DRIVE_URL', valor: extras.driveUrl, updated_at: agoraIso });
          }
          if (extras.spreadsheetUrl !== undefined) {
            rowsCfg.push({ chave: 'SPREADSHEET_URL', valor: extras.spreadsheetUrl, updated_at: agoraIso });
          }
          if (extras.webappUrl !== undefined) {
            rowsCfg.push({ chave: 'WEBAPP_URL', valor: extras.webappUrl, updated_at: agoraIso });
            registrarWebappUrlEmpresa(empId, extras.webappUrl);
          }
          if (extras.permitirEstoqueNegativo !== undefined) {
            rowsCfg.push({
              chave: 'PERMITIR_ESTOQUE_NEGATIVO',
              valor: extras.permitirEstoqueNegativo ? 'SIM' : 'NAO',
              updated_at: agoraIso
            });
          }
          if (extras.autoRefresh !== undefined) {
            rowsCfg.push({
              chave: 'AUTO_REFRESH',
              valor: extras.autoRefresh ? 'SIM' : 'NAO',
              updated_at: agoraIso
            });
          }
          if (extras.intervaloRefreshMin !== undefined) {
            rowsCfg.push({
              chave: 'INTERVALO_REFRESH',
              valor: String(extras.intervaloRefreshMin),
              updated_at: agoraIso
            });
          }
          if (extras.backupAuto !== undefined) {
            rowsCfg.push({
              chave: 'BACKUP_AUTO',
              valor: extras.backupAuto ? 'SIM' : 'NAO',
              updated_at: agoraIso
            });
          }
        }
        const { error: errCfg } = await client.from('config').upsert(rowsCfg, { onConflict: 'chave' });
        if (errCfg) {
          for (const row of rowsCfg) {
            await client
              .from('config')
              .update({ valor: row.valor, updated_at: row.updated_at })
              .eq('chave', row.chave);
          }
        }
      } catch (err) {
        registrarErroOperacional('dataRepository.salvarConfiguracoesEmpresa', err, undefined, 'aviso');
        // Sync com tabela legada config não bloqueia gravação multi-tenant em empresas
      }
    }

    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: 'Configurações da empresa salvas no Supabase!' };
  }

  const db = loadLocalDb();
  const emp = db.empresas.find((e) => e.id === empId);
  if (emp) {
    Object.assign(emp, dados);
    saveLocalDb(db);
  }
  return { ok: true, msg: 'Configurações salvas!' };
}


export async function criarNovaUnidade(
  sessao: SessaoAtiva,
  payload: {
    tipo: 'FILIAL' | 'NOVA_EMPRESA';
    nome: string;
    copiarProdutos: boolean;
    copiarClientes: boolean;
  }
): Promise<{ ok: boolean; msg: string; unidadesAtualizadas?: UnidadeResumo[]; empresaIdCriada?: string }> {
  if (payload.tipo === 'NOVA_EMPRESA' && sessao.usuario.perfil !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o Administrador Técnico pode criar uma Nova Empresa independente.' };
  }
  if (payload.tipo === 'FILIAL' && sessao.usuario.perfil !== 'DONO' && sessao.usuario.perfil !== 'ADMIN') {
    return { ok: false, msg: 'Apenas o Dono ou Administrador podem criar uma Filial.' };
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data, error } = await client.rpc('rpc_criar_unidade', {
        p_tipo: payload.tipo,
        p_nome: payload.nome.trim(),
        p_matriz_empresa_id: sessao.unidadeAtivaId,
        p_copiar_produtos: payload.copiarProdutos,
        p_copiar_clientes: payload.copiarClientes
      });
      if (error) return { ok: false, msg: error.message };
      const res = data as { ok: boolean; msg?: string; empresa_id?: string; grupo_id?: string };
      if (!res.ok) return { ok: false, msg: res.msg || 'Erro ao criar unidade.' };

      const novaLista = [...sessao.unidades];
      if (payload.tipo === 'FILIAL' && res.empresa_id) {
        novaLista.push({
          id: res.empresa_id,
          nome: payload.nome.trim(),
          tipo: 'FILIAL',
          grupo_id: res.grupo_id || sessao.empresa.grupo_id,
          ehMatriz: false
        });
      }
      return {
        ok: true,
        msg: payload.tipo === 'FILIAL'
          ? `Filial "${payload.nome}" criada e liberada no seletor do Dashboard!`
          : `Nova Empresa "${payload.nome}" criada com ambiente isolado!`,
        unidadesAtualizadas: novaLista,
        empresaIdCriada: res.empresa_id
      };
  }

  const db = loadLocalDb();
  const novaId = gerarId('EMP');
  const agora = new Date().toISOString();

  if (payload.tipo === 'FILIAL') {
    const matriz = db.empresas.find((e) => e.id === sessao.unidadeAtivaId) || db.empresas[0];
    const novaFilial: Empresa = {
      ...matriz,
      id: novaId,
      matriz_id: matriz.id,
      tipo: 'FILIAL',
      nome: payload.nome.trim(),
      setup_concluido: true,
      created_at: agora
    };
    db.empresas.push(novaFilial);

    // Mantém DONO(s) da Matriz com o mesmo login e senha
    const donosMatriz = db.usuarios.filter(
      (u) => u.empresa_id === matriz.id && u.perfil === 'DONO' && u.ativo
    );
    for (const dono of donosMatriz) {
      db.usuarios.push({
        ...dono,
        id: gerarId('USR'),
        empresa_id: novaId
      });
    }

    if (payload.copiarProdutos) {
      const prodsOrig = db.produtos.filter((p) => p.empresa_id === matriz.id);
      for (const p of prodsOrig) {
        db.produtos.push({ ...p, id: gerarId('PRD'), empresa_id: novaId, estoque_atual: 0 });
      }
    }
    if (payload.copiarClientes) {
      const cliOrig = db.clientes.filter((c) => c.empresa_id === matriz.id);
      for (const c of cliOrig) {
        db.clientes.push({ ...c, id: gerarId('CLI'), empresa_id: novaId, saldo_devedor: 0 });
      }
    }
  } else {
    const novoGrupo = gerarId('GRP');
    db.empresas.push({
      id: novaId,
      grupo_id: novoGrupo,
      tipo: 'MATRIZ',
      nome: payload.nome.trim(),
      dono_nome: '',
      cnpj: '',
      telefone: '',
      cidade: '',
      chave_pix: '',
      drive_folder_id: '',
      planilha_espelho_id: '',
      plano: 'PRO',
      status_assinatura: 'TRIAL',
      setup_concluido: false,
      created_at: agora
    });
  }

  saveLocalDb(db);
  return {
    ok: true,
    msg: payload.tipo === 'FILIAL'
      ? `Filial "${payload.nome}" criada e disponível no seletor do topo!`
      : `Nova Empresa "${payload.nome}" criada! No primeiro acesso ela abrirá a tela de Boas-Vindas.`,
    unidadesAtualizadas: buildUnidadesResumo(db.empresas, sessao.usuario),
    empresaIdCriada: novaId
  };
}

// ====================================================================
// 7. MOTOR DE RELATÓRIOS FILTRADOS (MÊS / DATA A DATA / PERÍODO)
// ====================================================================


export async function obterUltimoChatTelegramEmpresa(
  sessao: SessaoAtiva
): Promise<{ chatId?: string; nome?: string } | null> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  const res = await lerChaveConfigSaas<{ chatId?: string; nome?: string } | null>(
    client,
    `TG_ULTIMO_CHAT_${empId}`,
    `tg_ultimo_chat_${empId}`,
    null
  );
  return res?.chatId ? res : null;
}


export async function vincularChatIdDonoAutomatico(
  sessao: SessaoAtiva,
  chatId: string,
  botToken?: string
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const chatLimpo = String(chatId || '').trim();
  const tokLimpo = String(botToken || '').trim();
  if (!chatLimpo) return { ok: false, msg: 'Chat ID inválido.' };

  const client = getTenantSupabaseClient(sessao);
  const agoraIso = new Date().toISOString();

  if (client) {
    const patchEmp: Record<string, unknown> = {
      telegram_chat_id: chatLimpo,
      updated_at: agoraIso
    };
    if (tokLimpo) patchEmp.telegram_bot_token = tokLimpo;
    await client.from('empresas').update(patchEmp).eq('id', empId);

    const cfgRows: Array<{ chave: string; valor: string; updated_at: string }> = [
      { chave: 'TELEGRAM_DONO_CHAT_ID', valor: chatLimpo, updated_at: agoraIso }
    ];
    if (tokLimpo) {
      cfgRows.push({ chave: 'TELEGRAM_BOT_TOKEN', valor: tokLimpo, updated_at: agoraIso });
    }
    await client.from('config').upsert(cfgRows, { onConflict: 'chave' });

    // Vincula também ao usuário DONO (e garante que seja reconhecido como equipe, não cliente)
    const { data: usrs } = await client
      .from('usuarios')
      .select('id,perfil')
      .eq('empresa_id', empId)
      .eq('ativo', true);
    const dono =
      (usrs || []).find((u: { id: string; perfil?: string }) => String(u.perfil || '').toUpperCase() === 'DONO') ||
      (usrs || []).find((u: { id: string }) => u.id === sessao.usuario.id);

    if (dono?.id) {
      try {
        await client.from('usuarios').update({ telegram_chat_id: chatLimpo }).eq('id', dono.id);
      } catch (err) {
        registrarErroOperacional('dataRepository.vincularChatIdDonoAutomatico', err, undefined, 'aviso');
        // coluna opcional pode não existir em bancos antigos; salva em USUARIOS_CONTATOS abaixo
      }
      const keyUsr = `USUARIOS_CONTATOS_${empId.toUpperCase()}`;
      const mapa = await lerChaveConfigSaas<Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>>(
        client,
        keyUsr,
        `gn360_${keyUsr.toLowerCase()}`,
        {}
      );
      mapa[dono.id] = { ...(mapa[dono.id] || {}), telegram_chat_id: chatLimpo };
      await gravarChaveConfigSaas(client, keyUsr, `gn360_${keyUsr.toLowerCase()}`, mapa);
    }
  }

  const db = loadLocalDb();
  const empLocal = db.empresas.find((e) => e.id === empId);
  if (empLocal) {
    empLocal.telegram_chat_id = chatLimpo;
    if (tokLimpo) empLocal.telegram_bot_token = tokLimpo;
  }
  const donoLocal =
    db.usuarios.find((u) => u.empresa_id === empId && String(u.perfil || '').toUpperCase() === 'DONO') ||
    db.usuarios.find((u) => u.id === sessao.usuario.id);
  if (donoLocal) {
    donoLocal.telegram_chat_id = chatLimpo;
  }
  saveLocalDb(db);

  return {
    ok: true,
    msg: `Chat ID ${chatLimpo} vinculado ao Dono (Equipe) e salvo no banco!`
  };
}

export interface ConfigEvolutionSalva {
  url: string;
  instance: string;
  apiKey: string;
}

export async function obterConfigEvolutionEmpresa(
  sessao: SessaoAtiva
): Promise<ConfigEvolutionSalva | null> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  const res = await lerChaveConfigSaas<ConfigEvolutionSalva | null>(
    client,
    `EVO_CFG_${empId}`,
    `gn360_evo_cfg_${empId}`,
    null
  );
  if (!res || (!res.url && !res.instance && !res.apiKey)) return null;
  return {
    url: String(res.url || '').trim(),
    instance: String(res.instance || '').trim(),
    apiKey: String(res.apiKey || '').trim()
  };
}

export async function salvarConfigEvolutionEmpresa(
  sessao: SessaoAtiva,
  cfg: ConfigEvolutionSalva
): Promise<void> {
  const empId = sessao.unidadeAtivaId;
  const payload: ConfigEvolutionSalva = {
    url: String(cfg.url || '').trim(),
    instance: String(cfg.instance || '').trim(),
    apiKey: String(cfg.apiKey || '').trim()
  };
  try {
    if (payload.url) localStorage.setItem(`gn360_evo_url_${empId}`, payload.url);
    if (payload.instance) localStorage.setItem(`gn360_evo_inst_${empId}`, payload.instance);
    if (payload.apiKey) localStorage.setItem(`gn360_evo_key_${empId}`, payload.apiKey);
  } catch (err) {
    registrarErroOperacional('dataRepository.salvarConfigEvolutionEmpresa', err, { empresaId: empId }, 'aviso');
  }
  const client = getTenantSupabaseClient(sessao);
  await gravarChaveConfigSaas(client, `EVO_CFG_${empId}`, `gn360_evo_cfg_${empId}`, payload);
}

