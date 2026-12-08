import type {
  Cliente,
  Comanda,
  Compra,
  ConfigsSistemaExtras,
  ContaPagar,
  ContaReceber,
  DeliveryPedido,
  Empresa,
  LogAuditoria,
  Motoboy,
  MovimentoCaixa,
  PainelSnapshot,
  Produto,
  SessaoAtiva,
  Usuario,
  Venda
} from '../../types/domain';
import {
  DEFAULT_GAS_WEBAPP_URL
} from '../sheetBridgeService';
import { registrarErroOperacional } from '../loggerService';
import {
  isErroRedeOffline,
  isNavegadorOnline,
  lerSnapshotOfflineCache,
  salvarSnapshotOfflineCache
} from '../offlineSyncService';
import {
  LocalDatabase,
  loadLocalDb
} from './localDbSeed';
import {
  registrarWebappUrlEmpresa,
  carregarConfigsExtrasLocal,
  salvarConfigsExtrasLocal,
  lastAutoSyncSheetByEmpresa,
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  ehLembrarSessaoAtiva,
  lerJsonLocalStorage,
  gravarJsonLocalStorage,
  higienizarIdsDeliveryGenericos,
  higienizarIdsProdutosGenericos,
  deduplicarUsuariosEmpresa,
  higienizarIdsUsuariosGenericos,
  higienizarIdsClientesGenericos,
  normalizarNomeClienteChave
} from './sharedRepoHelpers';
import {
  salvarSessaoLocal,
  limparSessaoLocal
} from './authRepo';
import {
  contaPagarEstaCancelada,
  movimentoCaixaEstaCancelado
} from './financeiroRepo';

export function montarSnapshotLocal(
  db: LocalDatabase,
  sessao: SessaoAtiva,
  configsExtrasOverride?: ConfigsSistemaExtras
): PainelSnapshot {
  const empId = sessao.unidadeAtivaId;
  const empresa = db.empresas.find((e) => e.id === empId) || sessao.empresa;

  const produtos = db.produtos.filter((p) => p.empresa_id === empId);
  const vendas = db.vendas.filter((v) => v.empresa_id === empId);
  const comandas = (db.comandas || []).filter((c) => c.empresa_id === empId);
  const delivery = (db.delivery || []).filter((d) => d.empresa_id === empId);
  const caixa = db.caixa.filter((c) => c.empresa_id === empId);
  const contasPagar = db.contasPagar.filter((cp) => cp.empresa_id === empId);
  const contasReceberBruto = db.contasReceber.filter((cr) => cr.empresa_id === empId);
  const clientesBruto = db.clientes.filter((cl) => cl.empresa_id === empId);
  const mapaClientesUnicos = new Map<string, Cliente>();
  for (const cl of clientesBruto) {
    const chaveNome = normalizarNomeClienteChave(cl.nome);
    if (!chaveNome) continue;
    const existente = mapaClientesUnicos.get(chaveNome);
    if (!existente) {
      mapaClientesUnicos.set(chaveNome, cl);
    } else {
      const scoreNovo =
        (cl.telefone ? 1 : 0) +
        (cl.endereco ? 1 : 0) +
        (Number(cl.limite_fiado) > 0 ? 1 : 0) +
        (cl.observacao ? 1 : 0);
      const scoreAnt =
        (existente.telefone ? 1 : 0) +
        (existente.endereco ? 1 : 0) +
        (Number(existente.limite_fiado) > 0 ? 1 : 0) +
        (existente.observacao ? 1 : 0);
      if (scoreNovo > scoreAnt) {
        mapaClientesUnicos.set(chaveNome, cl);
      }
    }
  }
  const clientes = Array.from(mapaClientesUnicos.values());
  const logs = db.logs.filter((lg) => lg.empresa_id === empId);

  const pagosPorOrigem: Record<string, number> = {};
  for (const r of contasReceberBruto) {
    if (r.status === 'PAGO' && r.comanda_origem) {
      pagosPorOrigem[r.comanda_origem] = (pagosPorOrigem[r.comanda_origem] || 0) + (Number(r.valor) || 0);
    }
  }
  const contasReceber: ContaReceber[] = contasReceberBruto.map((r) => {
    const val = Number(r.valor) || 0;
    if (r.status === 'PAGO') {
      return { ...r, valor_recebido: val, valor_original: val };
    }
    const jaPago = pagosPorOrigem[r.id] || 0;
    return {
      ...r,
      valor_recebido: jaPago,
      valor_original: Number((val + jaPago).toFixed(2))
    };
  });

  const ultimoLogFiscal = logs.find((lg) => lg.acao === 'FECHAMENTO_FISCAL');
  const configsExtras = configsExtrasOverride || carregarConfigsExtrasLocal(empId);

  // Regra estrita: usuário ADMIN técnico fica oculto para perfis não-admin
  const usuarios = db.usuarios
    .filter((u) => u.empresa_id === empId && (sessao.usuario.perfil === 'ADMIN' || u.perfil !== 'ADMIN'))
    .map((u) => ({ ...u, senha_hash: undefined }));

  const hojeYmd = new Date().toISOString().slice(0, 10);
  const mesYm = hojeYmd.slice(0, 7);

  let faturamentoDia = 0;
  let faturamentoMes = 0;
  let vendasHojeCount = 0;

  const comandasEmVendasHoje = new Set<string>();
  const comandasEmVendasMes = new Set<string>();

  for (const v of vendas) {
    const dt = String(v.data_hora || '');
    const val = Number(v.valor_total) || 0;
    const isCmd = String(v.origem || '').toUpperCase().includes('COMANDA');
    const pedRaw = String(v.pedido_id || v.vendedor || '').trim();
    const pedMatch = pedRaw.match(/^(?:C-0*|#)?(\d+)$/i);
    const numCmd = pedMatch ? String(Number(pedMatch[1])) : '';

    if (dt.startsWith(hojeYmd)) {
      faturamentoDia += val;
      vendasHojeCount += 1;
      if (isCmd && numCmd) comandasEmVendasHoje.add(numCmd);
    }
    if (dt.startsWith(mesYm)) {
      faturamentoMes += val;
      if (isCmd && numCmd) comandasEmVendasMes.add(numCmd);
    }
  }

  // Pagamentos de comandas registrados no Caixa (abatimentos parciais em comandas abertas
  // ou fechamentos de comandas) entram imediatamente no Faturamento Hoje / Mês sem duplicar
  const pagosCmdAntesDeHoje: Record<string, number> = {};
  const pagosCmdAntesDoMes: Record<string, number> = {};

  for (const cx of caixa) {
    if (cx.tipo !== 'ENTRADA') continue;
    const val = Number(cx.valor) || 0;
    if (val <= 0) continue;
    const dt = String(cx.data_hora || '');
    const textoCmd = `${cx.origem || ''} ${cx.descricao || ''}`;
    if (!/comanda/i.test(textoCmd)) continue;

    const match =
      textoCmd.match(/Comanda\s*(?:C-0*)?#?(\d+)/i) ||
      textoCmd.match(/#(\d+)/);
    const numCmd = match ? String(Number(match[1])) : '';
    if (!numCmd) continue;

    if (dt < hojeYmd) {
      pagosCmdAntesDeHoje[numCmd] = (pagosCmdAntesDeHoje[numCmd] || 0) + val;
    }
    if (dt < `${mesYm}-01`) {
      pagosCmdAntesDoMes[numCmd] = (pagosCmdAntesDoMes[numCmd] || 0) + val;
    }

    if (dt.startsWith(hojeYmd) && !comandasEmVendasHoje.has(numCmd)) {
      faturamentoDia += val;
      vendasHojeCount += 1;
    }
    if (dt.startsWith(mesYm) && !comandasEmVendasMes.has(numCmd)) {
      faturamentoMes += val;
    }
  }

  for (const numCmd of comandasEmVendasHoje) {
    if (pagosCmdAntesDeHoje[numCmd]) {
      faturamentoDia = Math.max(0, faturamentoDia - pagosCmdAntesDeHoje[numCmd]);
    }
  }
  for (const numCmd of comandasEmVendasMes) {
    if (pagosCmdAntesDoMes[numCmd]) {
      faturamentoMes = Math.max(0, faturamentoMes - pagosCmdAntesDoMes[numCmd]);
    }
  }

  faturamentoDia = Number(faturamentoDia.toFixed(2));
  faturamentoMes = Number(faturamentoMes.toFixed(2));

  let saldoCaixa = 0;
  for (const cx of caixa) {
    if (movimentoCaixaEstaCancelado(cx)) continue;
    const val = Number(cx.valor) || 0;
    saldoCaixa += cx.tipo === 'ENTRADA' ? val : -val;
  }

  let valorEstoqueVenda = 0;
  let valorEstoqueCusto = 0;
  let produtosBaixoEstoque = 0;
  for (const p of produtos) {
    const qtd = Number(p.estoque_atual) || 0;
    valorEstoqueVenda += qtd * (Number(p.preco_venda) || 0);
    valorEstoqueCusto += qtd * (Number(p.custo_medio) || 0);
    if (qtd <= (Number(p.estoque_minimo) || 0)) {
      produtosBaixoEstoque += 1;
    }
  }

  const pagarPend = contasPagar.filter((c) => c.status !== 'PAGO' && !contaPagarEstaCancelada(c));
  const receberPend = contasReceber.filter((c) => c.status !== 'PAGO');

  return {
    empresa,
    configsExtras,
    ultimoFechamentoFiscal: ultimoLogFiscal?.data_hora,
    kpis: {
      faturamentoDia,
      faturamentoMes,
      vendasHojeCount,
      saldoCaixa,
      valorEstoqueVenda,
      valorEstoqueCusto,
      produtosBaixoEstoque,
      obrigacoesPendentesCount: pagarPend.length + receberPend.length,
      totalPagarPendente: pagarPend.reduce((acc, c) => acc + (Number(c.valor) || 0), 0),
      totalReceberPendente: receberPend.reduce((acc, c) => acc + (Number(c.valor) || 0), 0)
    },
    produtos,
    vendas,
    motoboys: lerJsonLocalStorage<Motoboy[]>(`gn360_motoboys_${empresa.id}`, []),
    comandas,
    delivery,
    caixa,
    contasPagar,
    contasReceber,
    clientes,
    usuarios,
    logs,
    compras: (() => {
      const lista = (db.compras || []).filter((c) => c.empresa_id === empId);
      const porFp = new Map<string, Compra>();
      for (const c of lista) {
        const ymd = String(c.data_hora || '').slice(0, 10);
        const fp = `${ymd}|${normalizarNomeClienteChave(c.produto_nome)}|${Number(c.quantidade) || 0}|${(Number(c.valor_total) || 0).toFixed(2)}|${normalizarNomeClienteChave(c.fornecedor)}`;
        const ex = porFp.get(fp);
        if (!ex) {
          porFp.set(fp, c);
        } else {
          const novoEhCpr = /^CPR/i.test(String(c.id || '')) || /^CPR/i.test(String(c.nota_fiscal || ''));
          const exEhCpr = /^CPR/i.test(String(ex.id || '')) || /^CPR/i.test(String(ex.nota_fiscal || ''));
          if (novoEhCpr && !exEhCpr) porFp.set(fp, c);
        }
      }
      return Array.from(porFp.values());
    })()
  };
}


export async function obterSnapshotUnidade(sessao: SessaoAtiva): Promise<PainelSnapshot> {
  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const empId = sessao.unidadeAtivaId;
    if (!isNavegadorOnline()) {
      const cached = lerSnapshotOfflineCache(empId);
      if (cached) return cached;
    }
    const empSuffixUpper = empId.toUpperCase();
    const chavesPermitidasConfig = [
      'SAAS_MASTER_CONFIG',
      ...(empId === 'EMP-MATRIZ-DEFAULT'
        ? [
            'NOME_DEPOSITO',
            'DONO',
            'CNPJ',
            'TELEFONE',
            'CIDADE',
            'CHAVE_PIX',
            'TELEGRAM_BOT_TOKEN',
            'TELEGRAM_DONO_CHAT_ID',
            'TAXA_DELIVERY_PADRAO',
            'LOGO_EMPRESA',
            'DRIVE_URL',
            'SPREADSHEET_URL',
            'WEBAPP_URL',
            'PERMITIR_ESTOQUE_NEGATIVO',
            'AUTO_REFRESH',
            'INTERVALO_REFRESH_MIN',
            'BACKUP_AUTO'
          ]
        : [])
    ];
    const filtroConfigOr = `chave.ilike.%_${empSuffixUpper},chave.in.(${chavesPermitidasConfig.join(',')})`;
    const cutoff7dIso = new Date(Date.now() - 7 * 86400000).toISOString();

    const [
      empRes,
      cfgRes,
      prodRes,
      vendRes,
      cmdRes,
      delRes,
      cxRes,
      pagRes,
      recRes,
      cliRes,
      usrRes,
      logRes,
      cmpRes
    ] = await Promise.all([
      client
        .from('empresas')
        .select('id,grupo_id,matriz_id,tipo,nome,dono_nome,cnpj,telefone,cidade,chave_pix,drive_folder_id,planilha_espelho_id,telegram_bot_token,telegram_chat_id,plano,status_assinatura,valido_ate,setup_concluido,created_at')
        .eq('id', empId)
        .single(),
      client.from('config').select('chave,valor').or(filtroConfigOr).then((r) => r, () => ({ data: [], error: null })),
      client
        .from('produtos')
        .select('id,empresa_id,nome,categoria,marca,volume,preco_venda,estoque_minimo,custo_medio,margem_pct,preco_sugerido,estoque_atual,ativo')
        .eq('empresa_id', empId)
        .order('nome'),
      client
        .from('vendas')
        .select('id,empresa_id,data_hora,produto_id,produto_nome,quantidade,valor_unitario,valor_total,forma_pagamento,origem,pedido_id,cliente_nome,vendedor')
        .eq('empresa_id', empId)
        .order('data_hora', { ascending: false })
        .limit(500),
      client
        .from('comandas')
        .select('id,empresa_id,pedido,cliente,mesa,status,data_abertura,data_fechamento,total,pago,saldo,operador')
        .eq('empresa_id', empId)
        .or(`status.eq.ABERTA,data_abertura.gte.${cutoff7dIso}`)
        .order('data_abertura', { ascending: false }),
      client
        .from('delivery')
        .select('id,empresa_id,pedido,cliente,telefone,endereco,status,valor_produtos,taxa_entrega,total,forma_pagamento,entregador,observacoes,data_hora')
        .eq('empresa_id', empId)
        .or(`status.in.(PENDENTE,PREPARANDO,EM_ROTA),data_hora.gte.${cutoff7dIso}`)
        .order('data_hora', { ascending: false }),
      client
        .from('caixa')
        .select('id,empresa_id,data_hora,tipo,valor,forma_pagamento,descricao,operador,origem')
        .eq('empresa_id', empId)
        .order('data_hora', { ascending: false })
        .limit(500),
      client
        .from('contas_a_pagar')
        .select('id,empresa_id,descricao,categoria,fornecedor,valor,vencimento,status,data_pagamento,forma_pagamento')
        .eq('empresa_id', empId)
        .order('vencimento'),
      client
        .from('contas_a_receber')
        .select('id,empresa_id,data,cliente,descricao,valor,status,data_pagamento,forma_pagamento,comanda_origem')
        .eq('empresa_id', empId)
        .order('data', { ascending: false }),
      client
        .from('clientes')
        .select('id,empresa_id,nome,telefone,endereco,limite_fiado,saldo_devedor,status,observacao')
        .eq('empresa_id', empId)
        .order('nome'),
      client
        .from('usuarios')
        .select('id,empresa_id,grupo_id,username,nome,email,perfil,ativo,telegram_chat_id,ultimo_acesso')
        .eq('empresa_id', empId),
      client
        .from('auditoria_logs')
        .select('id,empresa_id,data_hora,usuario,acao,detalhes')
        .eq('empresa_id', empId)
        .order('data_hora', { ascending: false })
        .limit(300),
      client
        .from('compras')
        .select('id,empresa_id,data_hora,fornecedor,nota_fiscal,produto_nome,quantidade,custo_unitario,valor_total,operador')
        .eq('empresa_id', empId)
        .order('data_hora', { ascending: false })
        .limit(200)
    ]);

    if (
      (empRes.error && isErroRedeOffline(empRes.error.message)) ||
      (!empRes.data && prodRes.error && isErroRedeOffline(prodRes.error.message))
    ) {
      const cached = lerSnapshotOfflineCache(empId);
      if (cached) return cached;
    }

    const cmdIdsVisiveis = ((cmdRes.data || []) as Array<{ id: string }>).map((c) => c.id);
    const delIdsVisiveis = ((delRes.data || []) as Array<{ id: string }>).map((d) => d.id);
    const [cmdItensRes, delItensRes] = await Promise.all([
      cmdIdsVisiveis.length > 0
        ? client
            .from('comanda_itens')
            .select('id,comanda_id,produto_id,produto_nome,quantidade,preco_unitario,subtotal,hora')
            .eq('empresa_id', empId)
            .in('comanda_id', cmdIdsVisiveis)
        : Promise.resolve({ data: [], error: null }),
      delIdsVisiveis.length > 0
        ? client
            .from('delivery_itens')
            .select('id,delivery_id,pedido,produto_nome,quantidade,preco_unitario,subtotal,hora')
            .eq('empresa_id', empId)
            .in('delivery_id', delIdsVisiveis)
        : Promise.resolve({ data: [], error: null })
    ]);

    if (empRes.error || !empRes.data) {
      limparSessaoLocal();
      throw new Error('SESSAO_EXPIRADA');
    }

    const cfgMap: Record<string, string> = {};
    if (Array.isArray(cfgRes.data)) {
      for (const row of cfgRes.data as Array<{ chave?: string; valor?: string }>) {
        const k = String(row.chave || '').trim().toUpperCase();
        if (k) cfgMap[k] = String(row.valor ?? '').trim();
      }
    }
    const chaveMesasCfg = `MESAS_UNIDADE_${empSuffixUpper}`;
    if (cfgMap[chaveMesasCfg] !== undefined) {
      try {
        localStorage.setItem(`gn360_mesas_${empId}`, cfgMap[chaveMesasCfg]);
      } catch (err) {
        registrarErroOperacional('snapshotRepo.salvarMesasLocal', err, { empresaId: empId }, 'aviso');
      }
    }

    const empresaBase = empRes.data as Empresa;
    const ehMatriz = empId === 'EMP-MATRIZ-DEFAULT';
    const empresa: Empresa = {
      ...empresaBase,
      nome: empresaBase.nome || (ehMatriz ? cfgMap.NOME_DEPOSITO : '') || '',
      dono_nome: empresaBase.dono_nome || (ehMatriz ? cfgMap.DONO : '') || '',
      cnpj: empresaBase.cnpj ?? (ehMatriz ? cfgMap.CNPJ : '') ?? '',
      telefone: empresaBase.telefone ?? (ehMatriz ? cfgMap.TELEFONE : '') ?? '',
      cidade: empresaBase.cidade ?? (ehMatriz ? cfgMap.CIDADE : '') ?? '',
      chave_pix: empresaBase.chave_pix ?? (ehMatriz ? cfgMap.CHAVE_PIX : '') ?? '',
      telegram_bot_token: empresaBase.telegram_bot_token || (ehMatriz ? cfgMap.TELEGRAM_BOT_TOKEN : '') || '',
      telegram_chat_id: empresaBase.telegram_chat_id || (ehMatriz ? cfgMap.TELEGRAM_DONO_CHAT_ID : '') || ''
    };

    const extrasLocal = carregarConfigsExtrasLocal(empId);
    const driveDeEmpresaId = empresaBase.drive_folder_id
      ? `https://drive.google.com/drive/folders/${empresaBase.drive_folder_id}`
      : '';
    const spreadsheetDeEmpresaId = empresaBase.planilha_espelho_id
      ? `https://docs.google.com/spreadsheets/d/${empresaBase.planilha_espelho_id}/edit`
      : '';
    const driveLimpoExplicitamente =
      empresaBase.drive_folder_id === '' && !extrasLocal.driveUrl;
    const spreadsheetLimpoExplicitamente =
      empresaBase.planilha_espelho_id === '' && !extrasLocal.spreadsheetUrl;
    const configsExtras: ConfigsSistemaExtras = {
      permitirEstoqueNegativo:
        ehMatriz && cfgMap.PERMITIR_ESTOQUE_NEGATIVO !== undefined
          ? cfgMap.PERMITIR_ESTOQUE_NEGATIVO.toUpperCase() === 'SIM'
          : extrasLocal.permitirEstoqueNegativo,
      driveUrl: driveLimpoExplicitamente
        ? ''
        : driveDeEmpresaId || extrasLocal.driveUrl || (ehMatriz && cfgMap.DRIVE_URL) || '',
      spreadsheetUrl: spreadsheetLimpoExplicitamente
        ? ''
        : spreadsheetDeEmpresaId ||
          extrasLocal.spreadsheetUrl ||
          (ehMatriz && cfgMap.SPREADSHEET_URL) ||
          '',
      webappUrl:
        extrasLocal.webappUrl ||
        (ehMatriz && cfgMap.WEBAPP_URL) ||
        (ehMatriz ? DEFAULT_GAS_WEBAPP_URL : ''),
      autoRefresh:
        ehMatriz && cfgMap.AUTO_REFRESH !== undefined
          ? cfgMap.AUTO_REFRESH.toUpperCase() === 'SIM'
          : extrasLocal.autoRefresh,
      intervaloRefreshMin:
        ehMatriz && cfgMap.INTERVALO_REFRESH
          ? Math.max(1, parseInt(cfgMap.INTERVALO_REFRESH, 10) || 5)
          : extrasLocal.intervaloRefreshMin,
      backupAuto:
        ehMatriz && cfgMap.BACKUP_AUTO !== undefined
          ? cfgMap.BACKUP_AUTO.toUpperCase() === 'SIM'
          : extrasLocal.backupAuto,
      taxaDeliveryPadrao: Number(
        cfgMap[`TAXA_DELIVERY_PADRAO_${empId.toUpperCase()}`] ??
          (ehMatriz ? cfgMap.TAXA_DELIVERY_PADRAO : undefined) ??
          extrasLocal.taxaDeliveryPadrao ??
          5
      ),
      descontoMaximoDinheiroPct: Number(
        cfgMap[`DESCONTO_MAX_DINHEIRO_${empId.toUpperCase()}`] ??
          extrasLocal.descontoMaximoDinheiroPct ??
          0
      ) || 0,
      logoUrl:
        cfgMap[`EMPRESA_LOGO_${empId.toUpperCase()}`] ||
        (ehMatriz ? cfgMap.LOGO_EMPRESA : '') ||
        extrasLocal.logoUrl ||
        ''
    };
    registrarWebappUrlEmpresa(empId, configsExtras.webappUrl);
    salvarConfigsExtrasLocal(empId, {
      taxaDeliveryPadrao: configsExtras.taxaDeliveryPadrao,
      descontoMaximoDinheiroPct: configsExtras.descontoMaximoDinheiroPct
    });

    if (empId === sessao.empresa.id) {
      salvarSessaoLocal({ ...sessao, empresa }, ehLembrarSessaoAtiva());
    }

    const cmdItens = (cmdItensRes.data || []) as Array<Record<string, unknown>>;
    const comandasComItens: Comanda[] = ((cmdRes.data || []) as Comanda[]).map((c) => ({
      ...c,
      itens: cmdItens
        .filter((it) => it.comanda_id === c.id)
        .map((it) => ({
          id: String(it.id),
          produto_id: String(it.produto_id || ''),
          produto_nome: String(it.produto_nome),
          quantidade: Number(it.quantidade) || 0,
          preco_unitario: Number(it.preco_unitario) || 0,
          subtotal: Number(it.subtotal) || 0,
          hora: String(it.hora || '')
        }))
    }));

    const delItens = (delItensRes.data || []) as Array<Record<string, unknown>>;
    const deliveryComItens: DeliveryPedido[] = ((delRes.data || []) as DeliveryPedido[]).map((d) => ({
      ...d,
      itens: delItens
        .filter((it) => it.delivery_id === d.id)
        .map((it) => ({
          id: String(it.id),
          produto_id: String(it.produto_id || ''),
          produto_nome: String(it.produto_nome),
          quantidade: Number(it.quantidade) || 0,
          preco_unitario: Number(it.preco_unitario) || 0,
          subtotal: Number(it.subtotal) || 0,
          hora: String(it.hora || '')
        }))
    }));

    let validadesMap: Record<string, string> = {};
    try {
      const rawVal = cfgMap[`PRODUTOS_VALIDADE_${empId.toUpperCase()}`];
      if (rawVal) validadesMap = JSON.parse(rawVal) as Record<string, string>;
    } catch (err) {
      registrarErroOperacional('dataRepository.obterSnapshotUnidade', err, undefined, 'aviso');
      validadesMap = lerJsonLocalStorage<Record<string, string>>(`gn360_validades_${empId}`, {});
    }

    let disponibilidadeMap: Record<string, Produto['disponibilidade']> = {};
    try {
      const rawDisp = cfgMap[`PRODUTOS_DISPONIBILIDADE_${empId.toUpperCase()}`];
      if (rawDisp) {
        disponibilidadeMap = JSON.parse(rawDisp) as Record<string, Produto['disponibilidade']>;
      } else {
        disponibilidadeMap = lerJsonLocalStorage<Record<string, Produto['disponibilidade']>>(
          `gn360_produtos_disp_${empId}`,
          {}
        );
      }
    } catch (err) {
      registrarErroOperacional('dataRepository.obterSnapshotUnidade.disponibilidade', err, { empresaId: empId }, 'aviso');
      disponibilidadeMap = lerJsonLocalStorage<Record<string, Produto['disponibilidade']>>(
        `gn360_produtos_disp_${empId}`,
        {}
      );
    }

    let contatosUsrMap: Record<string, { telegram_chat_id?: string; whatsapp_id?: string }> = {};
    try {
      const rawUsr = cfgMap[`USUARIOS_CONTATOS_${empId.toUpperCase()}`];
      if (rawUsr) contatosUsrMap = JSON.parse(rawUsr) as Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>;
    } catch (err) {
      registrarErroOperacional('dataRepository.obterSnapshotUnidade', err, undefined, 'aviso');
      contatosUsrMap = lerJsonLocalStorage<Record<string, { telegram_chat_id?: string; whatsapp_id?: string }>>(
        `gn360_usr_contatos_${empId}`,
        {}
      );
    }

    if (cfgMap[`MOTOBOYS_${empId.toUpperCase()}`]) {
      try {
        const mbParsed = JSON.parse(cfgMap[`MOTOBOYS_${empId.toUpperCase()}`]) as Motoboy[];
        if (Array.isArray(mbParsed)) {
          gravarJsonLocalStorage(`gn360_motoboys_${empId}`, mbParsed);
        }
      } catch (err) {
        registrarErroOperacional('dataRepository.obterSnapshotUnidade', err, undefined, 'aviso');
        // ignore
      }
    }

    const produtosMesclados = ((prodRes.data || []) as Produto[]).map((p) => ({
      ...p,
      data_validade: validadesMap[p.id] || p.data_validade || '',
      disponibilidade: disponibilidadeMap[p.id] || p.disponibilidade
    }));
    const tinhaIdGenerico = produtosMesclados.some((p) => !/^PRD-\d{4,}$/i.test(String(p.id || '').trim()));
    const produtosHigienizados = await higienizarIdsProdutosGenericos(client, empId, produtosMesclados);
    const tinhaDeliveryGenerico = deliveryComItens.some((d) => !/^DEL-\d{4,}$/i.test(String(d.id || '').trim()));
    const deliverysHigienizados = await higienizarIdsDeliveryGenericos(client, empId, deliveryComItens);
    const usuariosMesclados = ((usrRes.data || []) as Usuario[]).map((u) => {
      const extra = contatosUsrMap[u.id] || {};
      return {
        ...u,
        telegram_chat_id: u.telegram_chat_id || extra.telegram_chat_id || '',
        whatsapp_id: u.whatsapp_id || extra.whatsapp_id || ''
      };
    });
    const usuariosSemDuplicados = await deduplicarUsuariosEmpresa(
      client,
      empId,
      usuariosMesclados,
      sessao.usuario.id
    );
    const tinhaUsuarioGenerico = usuariosSemDuplicados.some(
      (u) =>
        u.perfil !== 'ADMIN' &&
        u.id !== sessao.usuario.id &&
        !/^USR-\d{4,}$/i.test(String(u.id || '').trim())
    );
    const usuariosHigienizados = await higienizarIdsUsuariosGenericos(
      client,
      empId,
      usuariosSemDuplicados,
      sessao.usuario.id
    );
    const clientesBrutos = (cliRes.data || []) as Cliente[];
    const tinhaClienteGenerico = clientesBrutos.some(
      (c) => !/^CLI-\d{4,}$/i.test(String(c.id || '').trim())
    );
    const clientesHigienizados = await higienizarIdsClientesGenericos(client, empId, clientesBrutos);
    if (
      tinhaIdGenerico ||
      tinhaDeliveryGenerico ||
      tinhaUsuarioGenerico ||
      tinhaClienteGenerico ||
      Date.now() - (lastAutoSyncSheetByEmpresa.get(empId) || 0) > 45000
    ) {
      notificarPlanilhaPosMutacao(sessao);
    }

    const tempDb: LocalDatabase = {
      empresas: [empresa],
      usuarios: usuariosHigienizados,
      produtos: produtosHigienizados,
      vendas: (vendRes.data || []) as Venda[],
      comandas: comandasComItens,
      delivery: deliverysHigienizados,
      caixa: (cxRes.data || []) as MovimentoCaixa[],
      contasPagar: (pagRes.data || []) as ContaPagar[],
      contasReceber: (recRes.data || []) as ContaReceber[],
      clientes: clientesHigienizados,
      logs: (logRes.data || []) as LogAuditoria[],
      compras: (cmpRes.data || []) as Compra[]
    };
    const snapshotFinal = montarSnapshotLocal(tempDb, sessao, configsExtras);
    salvarSnapshotOfflineCache(empId, snapshotFinal);
    return snapshotFinal;
  }

  const db = loadLocalDb();
  return montarSnapshotLocal(db, sessao);
}

// ====================================================================
// 3. PDV & VENDAS
// ====================================================================

