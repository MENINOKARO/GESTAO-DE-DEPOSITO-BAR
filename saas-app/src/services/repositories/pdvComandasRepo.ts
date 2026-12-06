import type {
  Comanda,
  ComandaItem,
  FormaPagamento,
  ItemCarrinho,
  Produto,
  SessaoAtiva
} from '../../types/domain';
import {
  formatarMoeda,
  formatarPadraoEscrita,
  gerarId
} from '../../utils/formatters';
import {
  loadLocalDb,
  saveLocalDb,
  appendLocalLog
} from './localDbSeed';
import {
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  gerarProximoIdSequencial,
  calcularProximoNumeroSequencial,
  gerarProximoIdVendaBalcao,
  normalizarNomeClienteChave,
  carregarConfigsExtrasLocal
} from './sharedRepoHelpers';
import {
  validarLimiteFiadoCliente
} from './clientesEquipeRepo';
import {
  calcularDescontoDinheiro,
  distribuirDescontoNosItens
} from '../../utils/descontoDinheiro';
import {
  enfileirarOperacaoOffline,
  isErroRedeOffline,
  isNavegadorOnline
} from '../offlineSyncService';

export async function registrarVendaPdv(
  sessao: SessaoAtiva,
  itens: ItemCarrinho[],
  formaPagamento: FormaPagamento,
  clienteNome: string,
  permitirEstoqueNegativo = false,
  descontoPct = 0
): Promise<{ ok: boolean; msg: string; pedidoId?: string }> {
  if (itens.length === 0) {
    return { ok: false, msg: 'Adicione pelo menos 1 produto ao carrinho.' };
  }

  const empId = sessao.unidadeAtivaId;
  const limiteDesconto = Number(carregarConfigsExtrasLocal(empId).descontoMaximoDinheiroPct) || 0;

  if (formaPagamento === 'Fiado') {
    const totalPdv = itens.reduce((acc, i) => acc + i.quantidade * i.produto.preco_venda, 0);
    const valLim = await validarLimiteFiadoCliente(sessao, clienteNome, totalPdv);
    if (!valLim.ok) return { ok: false, msg: valLim.msg || 'Limite de fiado excedido.' };
  }

  const supaClient = getTenantSupabaseClient(sessao);
  const perfil = String(sessao.usuario.perfil || '').toUpperCase();
  const podeAlterarValor = perfil === 'ADMIN' || perfil === 'DONO';

  if (supaClient) {
    if (!isNavegadorOnline()) {
      const off = enfileirarOperacaoOffline(empId, 'REGISTRAR_VENDA_PDV', {
        itens,
        formaPagamento,
        clienteNome,
        permitirEstoqueNegativo,
        descontoPct
      });
      return {
        ok: true,
        msg: '📴 Sem internet: venda salva na fila offline e será sincronizada automaticamente!',
        pedidoId: off.id
      };
    }
    const ids = Array.from(new Set(itens.map((i) => i.produto.id)));
    const { data: prodsDb } = await supaClient
      .from('produtos')
      .select('id,nome,estoque_atual,preco_venda')
      .eq('empresa_id', empId)
      .in('id', ids);
    const mapaEst = new Map<string, number>();
    const mapaPreco = new Map<string, number>();
    ((prodsDb || []) as Array<{ id: string; estoque_atual: number; preco_venda: number }>).forEach((r) => {
      mapaEst.set(r.id, Number(r.estoque_atual) || 0);
      mapaPreco.set(r.id, Number(r.preco_venda) || 0);
    });

    if (!permitirEstoqueNegativo) {
      for (const item of itens) {
        const disp = mapaEst.has(item.produto.id)
          ? (mapaEst.get(item.produto.id) as number)
          : Number(item.produto.estoque_atual) || 0;
        if (item.quantidade > disp) {
          return {
            ok: false,
            msg: `Venda bloqueada: "${item.produto.nome}" possui apenas ${disp} un em estoque!`
          };
        }
      }
    }

    const itensBaseSupa = itens.map((i) => ({
      item: i,
      quantidade: i.quantidade,
      precoUnitario: podeAlterarValor
        ? i.produto.preco_venda
        : mapaPreco.get(i.produto.id) ?? i.produto.preco_venda
    }));
    const brutoSupa = itensBaseSupa.reduce((acc, x) => acc + x.quantidade * x.precoUnitario, 0);
    const descSupa = calcularDescontoDinheiro(brutoSupa, formaPagamento, descontoPct, limiteDesconto);
    const itensLiquidosSupa = distribuirDescontoNosItens(itensBaseSupa, descSupa.descontoValor);

    const payloadItens = itensLiquidosSupa.map((x) => ({
      produto_id: x.item.produto.id,
      produto_nome: x.item.produto.nome,
      quantidade: x.quantidade,
      preco_unitario: x.precoUnitarioLiquido
    }));
    const { data, error } = await supaClient.rpc('rpc_registrar_venda_atomica', {
      p_empresa_id: empId,
      p_itens: payloadItens,
      p_forma_pagamento: formaPagamento,
      p_cliente_nome: clienteNome.trim(),
      p_origem: 'Balcão',
      p_operador: sessao.usuario.username
    });
    if (error) {
      if (isErroRedeOffline(error.message)) {
        const off = enfileirarOperacaoOffline(empId, 'REGISTRAR_VENDA_PDV', {
          itens,
          formaPagamento,
          clienteNome,
          permitirEstoqueNegativo,
          descontoPct
        });
        return {
          ok: true,
          msg: '📴 Sem internet: venda salva na fila offline e será sincronizada automaticamente!',
          pedidoId: off.id
        };
      }
      return { ok: false, msg: error.message };
    }
    const res = data as { ok: boolean; msg?: string; pedido_id?: string };
    if (res.ok && res.pedido_id) {
      const novoPedBalcao = await gerarProximoIdVendaBalcao(supaClient, empId);
      await supaClient
        .from('vendas')
        .update({ pedido_id: novoPedBalcao })
        .eq('empresa_id', empId)
        .eq('pedido_id', res.pedido_id);
      await supaClient
        .from('caixa')
        .update({ descricao: `Venda ${novoPedBalcao}` })
        .eq('empresa_id', empId)
        .ilike('descricao', `%${res.pedido_id}%`);
      notificarPlanilhaPosMutacao(sessao);
      return {
        ok: true,
        msg: `Venda ${novoPedBalcao} registrada com sucesso!`,
        pedidoId: novoPedBalcao
      };
    }
    if (res.ok) notificarPlanilhaPosMutacao(sessao);
    return {
      ok: Boolean(res.ok),
      msg: res.ok ? `Venda ${res.pedido_id} registrada com sucesso!` : (res.msg || 'Erro ao finalizar venda.'),
      pedidoId: res.pedido_id
    };
  }

  const db = loadLocalDb();
  if (!permitirEstoqueNegativo) {
    for (const item of itens) {
      const prodDb = db.produtos.find((p) => p.id === item.produto.id && p.empresa_id === empId);
      const disp = prodDb ? Number(prodDb.estoque_atual) || 0 : 0;
      if (item.quantidade > disp) {
        return {
          ok: false,
          msg: `Venda bloqueada: "${item.produto.nome}" possui apenas ${disp} un em estoque!`
        };
      }
    }
  }
  const agora = new Date().toISOString();
  let maxB = 0;
  for (const v of db.vendas) {
    if (v.empresa_id !== empId) continue;
    const m = String(v.pedido_id || '').match(/^B\s*-\s*0*(\d+)/i);
    if (m) maxB = Math.max(maxB, Number(m[1]) || 0);
  }
  const pedidoId = `B - ${String(maxB + 1).padStart(4, '0')}`;
  let total = 0;
  const itensBaseLocal = itens.map((item) => ({
    item,
    quantidade: item.quantidade,
    precoUnitario: item.produto.preco_venda
  }));
  const brutoLocal = itensBaseLocal.reduce((acc, x) => acc + x.quantidade * x.precoUnitario, 0);
  const descLocal = calcularDescontoDinheiro(brutoLocal, formaPagamento, descontoPct, limiteDesconto);
  const itensLiquidosLocal = distribuirDescontoNosItens(itensBaseLocal, descLocal.descontoValor);

  for (const x of itensLiquidosLocal) {
    const item = x.item;
    const subtotal = x.valorTotalLiquido;
    total += subtotal;

    db.vendas.unshift({
      id: gerarId('VN'),
      empresa_id: empId,
      data_hora: agora,
      produto_id: item.produto.id,
      produto_nome: item.produto.nome,
      quantidade: item.quantidade,
      valor_unitario: x.precoUnitarioLiquido,
      valor_total: subtotal,
      forma_pagamento: formaPagamento,
      origem: 'Balcão',
      pedido_id: pedidoId,
      cliente_nome: clienteNome.trim() || 'Consumidor Balcão',
      vendedor: sessao.usuario.username
    });

    const prod = db.produtos.find((p) => p.id === item.produto.id && p.empresa_id === empId);
    if (prod) {
      prod.estoque_atual = Math.max(0, Number(prod.estoque_atual) - item.quantidade);
    }
  }

  if (formaPagamento === 'Fiado') {
    db.contasReceber.unshift({
      id: gerarId('REC'),
      empresa_id: empId,
      data: agora,
      cliente: clienteNome.trim() || 'Cliente Balcão',
      descricao: `Venda Fiado ${pedidoId}`,
      valor: total,
      status: 'PENDENTE',
      comanda_origem: pedidoId
    });
  } else {
    db.caixa.unshift({
      id: gerarId('CX'),
      empresa_id: empId,
      data_hora: agora,
      tipo: 'ENTRADA',
      valor: total,
      forma_pagamento: formaPagamento,
      descricao: `Venda ${pedidoId}`,
      operador: sessao.usuario.username,
      origem: 'Balcão'
    });
  }

  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    'VENDA_PDV',
    `Pedido ${pedidoId} — ${formatarMoeda(total)} (${formaPagamento})`
  );
  saveLocalDb(db);

  return { ok: true, msg: `Venda ${pedidoId} concluída (${formatarMoeda(total)})!`, pedidoId };
}

// ====================================================================
// 4. ESTOQUE & PRODUTOS
// ====================================================================


export async function abrirComanda(
  sessao: SessaoAtiva,
  cliente: string,
  mesa = ''
): Promise<{ ok: boolean; msg: string; comanda?: Comanda }> {
  const empId = sessao.unidadeAtivaId;
  const nomeCli = cliente.trim();
  const mesaLimpa = formatarPadraoEscrita(mesa.trim());
  if (!nomeCli) return { ok: false, msg: 'Informe o nome do cliente para abrir a comanda.' };
  const nomeChave = normalizarNomeClienteChave(nomeCli);
  const ehGenerico = !nomeChave || nomeChave === 'balcao' || nomeChave === 'cliente balcao';

  const clientCmd = getTenantSupabaseClient(sessao);
  if (clientCmd) {
    const { data: existentes } = await clientCmd
      .from('comandas')
      .select('id,pedido,cliente,mesa,status')
      .eq('empresa_id', empId);
    if (mesaLimpa) {
      const mesaOcupada = ((existentes || []) as Array<{ id: string; pedido?: string; cliente?: string; mesa?: string; status?: string }>).find(
        (c) =>
          String(c.status || '').trim().toUpperCase() === 'ABERTA' &&
          String(c.mesa || '').trim().toLowerCase() === mesaLimpa.toLowerCase()
      );
      if (mesaOcupada) {
        return {
          ok: false,
          msg: `A mesa "${mesaLimpa}" já está ocupada pela comanda #${mesaOcupada.pedido || mesaOcupada.id} (${mesaOcupada.cliente}).`
        };
      }
    }
    if (!ehGenerico) {
      const abertaDup = ((existentes || []) as Array<{ id: string; pedido?: string; cliente?: string; status?: string }>).find(
        (c) =>
          String(c.status || '').trim().toUpperCase() === 'ABERTA' &&
          normalizarNomeClienteChave(c.cliente || '') === nomeChave
      );
      if (abertaDup) {
        return {
          ok: false,
          msg: `Já existe uma comanda aberta (#${abertaDup.pedido || abertaDup.id}) para o cliente "${abertaDup.cliente}".`
        };
      }
    }
    let pedidoSeq = calcularProximoNumeroSequencial(
      ((existentes || []) as Array<{ pedido?: string }>).map((r) => r.pedido)
    );

    const cmdId = await gerarProximoIdSequencial(clientCmd, 'comandas', 'CMD', empId, 4);
    const nova: Comanda = {
      id: cmdId,
      empresa_id: empId,
      pedido: pedidoSeq,
      cliente: formatarPadraoEscrita(nomeCli) || 'Balcão',
      mesa: mesaLimpa,
      status: 'ABERTA',
      data_abertura: new Date().toISOString(),
      total: 0,
      pago: 0,
      saldo: 0,
      operador: sessao.usuario.username,
      itens: []
    };

    const { itens: _omit, ...row } = nova;
    void _omit;
    let { error } = await clientCmd.from('comandas').insert(row);
    if (error && (error.code === '23505' || String(error.message).includes('23505'))) {
      pedidoSeq = String(parseInt(pedidoSeq, 10) + 1);
      nova.pedido = pedidoSeq;
      const retryRes = await clientCmd.from('comandas').insert({ ...row, pedido: pedidoSeq });
      error = retryRes.error;
    }
    if (error) return { ok: false, msg: error.message };
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Comanda #${nova.pedido} aberta!`, comanda: nova };
  }

  const db = loadLocalDb();
  if (mesaLimpa) {
    const mesaOcupadaLocal = db.comandas.find(
      (c) =>
        c.empresa_id === empId &&
        String(c.status || '').trim().toUpperCase() === 'ABERTA' &&
        String(c.mesa || '').trim().toLowerCase() === mesaLimpa.toLowerCase()
    );
    if (mesaOcupadaLocal) {
      return {
        ok: false,
        msg: `A mesa "${mesaLimpa}" já está ocupada pela comanda #${mesaOcupadaLocal.pedido || mesaOcupadaLocal.id} (${mesaOcupadaLocal.cliente}).`
      };
    }
  }
  const pedidoLocal = calcularProximoNumeroSequencial(
    db.comandas.filter((c) => c.empresa_id === empId).map((c) => c.pedido)
  );
  const novaLocal: Comanda = {
    id: gerarId('CMDB'),
    empresa_id: empId,
    pedido: pedidoLocal,
    cliente: nomeCli,
    mesa: mesaLimpa,
    status: 'ABERTA',
    data_abertura: new Date().toISOString(),
    total: 0,
    pago: 0,
    saldo: 0,
    operador: sessao.usuario.username,
    itens: []
  };
  db.comandas.unshift(novaLocal);
  appendLocalLog(db, empId, sessao.usuario.username, 'COMANDA_ABERTA', `${novaLocal.pedido} (${nomeCli})`);
  saveLocalDb(db);
  return { ok: true, msg: `Comanda #${novaLocal.pedido} aberta para ${nomeCli}!`, comanda: novaLocal };
}


export async function adicionarItemComanda(
  sessao: SessaoAtiva,
  comandaId: string,
  produto: Produto,
  quantidade: number,
  precoUnitarioCustom?: number,
  permitirEstoqueNegativo = false
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const qtd = Math.max(1, Number(quantidade) || 1);
  const perfil = String(sessao.usuario.perfil || '').toUpperCase();
  const podeAlterarValor = perfil === 'ADMIN' || perfil === 'DONO';
  const precoUnit =
    podeAlterarValor && precoUnitarioCustom !== undefined && Number(precoUnitarioCustom) > 0
      ? Number(precoUnitarioCustom)
      : Number(produto.preco_venda) || 0;
  const subtotal = Number((qtd * precoUnit).toFixed(2));
  const agora = new Date().toISOString();

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data: prodRow } = await client
      .from('produtos')
      .select('estoque_atual')
      .eq('id', produto.id)
      .eq('empresa_id', empId)
      .single();
    const estoqueAtual = prodRow
      ? Number((prodRow as { estoque_atual: number }).estoque_atual) || 0
      : Number(produto.estoque_atual) || 0;

    if (!permitirEstoqueNegativo && qtd > estoqueAtual) {
      return {
        ok: false,
        msg:
          estoqueAtual <= 0
            ? `❌ O produto "${produto.nome}" está ESGOTADO no estoque!`
            : `⚠️ Estoque insuficiente para "${produto.nome}" (${estoqueAtual} un disponíveis).`
      };
    }

    const { data: cmdRow, error: errCmd } = await client
      .from('comandas')
      .select('id,empresa_id,pedido,cliente,status,data_abertura,data_fechamento,total,pago,saldo,operador')
      .eq('id', comandaId)
      .eq('empresa_id', empId)
      .single();
    if (errCmd || !cmdRow) return { ok: false, msg: 'Comanda não encontrada.' };

    await client.from('comanda_itens').insert({
      id: gerarId('CIT'),
      empresa_id: empId,
      comanda_id: comandaId,
      pedido: (cmdRow as Comanda).pedido,
      produto_id: produto.id,
      produto_nome: produto.nome,
      quantidade: qtd,
      preco_unitario: precoUnit,
      subtotal,
      hora: agora
    });

    const novoTotal = Number((Number((cmdRow as Comanda).total) + subtotal).toFixed(2));
    const novoSaldo = Math.max(0, Number((novoTotal - Number((cmdRow as Comanda).pago)).toFixed(2)));
    await client
      .from('comandas')
      .update({ total: novoTotal, saldo: novoSaldo, updated_at: agora })
      .eq('id', comandaId);

    await client
      .from('produtos')
      .update({ estoque_atual: Math.max(0, estoqueAtual - qtd), updated_at: agora })
      .eq('id', produto.id)
      .eq('empresa_id', empId);

    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `${qtd}x ${produto.nome} adicionado à comanda!` };
  }

  const db = loadLocalDb();
  const cmd = db.comandas.find((c) => c.id === comandaId && c.empresa_id === empId);
  if (!cmd) return { ok: false, msg: 'Comanda não encontrada.' };

  const prod = db.produtos.find((p) => p.id === produto.id && p.empresa_id === empId);
  const estoqueAtual = prod ? Number(prod.estoque_atual) || 0 : Number(produto.estoque_atual) || 0;
  if (!permitirEstoqueNegativo && qtd > estoqueAtual) {
    return {
      ok: false,
      msg:
        estoqueAtual <= 0
          ? `❌ O produto "${produto.nome}" está ESGOTADO no estoque!`
          : `⚠️ Estoque insuficiente para "${produto.nome}" (${estoqueAtual} un disponíveis).`
    };
  }

  cmd.itens.push({
    id: gerarId('CIT'),
    produto_id: produto.id,
    produto_nome: produto.nome,
    quantidade: qtd,
    preco_unitario: precoUnit,
    subtotal,
    hora: agora
  });
  cmd.total = Number((cmd.total + subtotal).toFixed(2));
  cmd.saldo = Math.max(0, Number((cmd.total - cmd.pago).toFixed(2)));

  if (prod) {
    prod.estoque_atual = Math.max(0, prod.estoque_atual - qtd);
  }
  saveLocalDb(db);
  return { ok: true, msg: `${qtd}x ${produto.nome} adicionado à comanda!` };
}


export async function removerItemComanda(
  sessao: SessaoAtiva,
  comanda: Comanda,
  item: ComandaItem
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const novoTotal = Math.max(0, Number((comanda.total - item.subtotal).toFixed(2)));
  const novoSaldo = Math.max(0, Number((novoTotal - comanda.pago).toFixed(2)));
  const agora = new Date().toISOString();

  const clientRem = getTenantSupabaseClient(sessao);
  if (clientRem) {
    await clientRem.from('comanda_itens').delete().eq('id', item.id).eq('empresa_id', empId);
    await clientRem
      .from('comandas')
      .update({ total: novoTotal, saldo: novoSaldo, updated_at: agora })
      .eq('id', comanda.id)
      .eq('empresa_id', empId);
    if (item.produto_id) {
      const { data: prodRow } = await clientRem
        .from('produtos')
        .select('estoque_atual')
        .eq('id', item.produto_id)
        .single();
      if (prodRow) {
        await clientRem
          .from('produtos')
          .update({ estoque_atual: (Number((prodRow as { estoque_atual: number }).estoque_atual) || 0) + item.quantidade })
          .eq('id', item.produto_id);
      }
    }
    await clientRem.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'COMANDA_ESTORNO_ITEM',
      detalhes: `Comanda #${comanda.pedido} (${comanda.cliente}): -${item.quantidade}x ${item.produto_nome} (${formatarMoeda(item.subtotal)})`,
      canal: 'WEB'
    });
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Item "${item.produto_nome}" estornado para o estoque!` };
  }

  const db = loadLocalDb();
  const alvo = db.comandas.find((c) => c.id === comanda.id && c.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Comanda não encontrada.' };
  alvo.itens = alvo.itens.filter((i) => i.id !== item.id);
  alvo.total = novoTotal;
  alvo.saldo = novoSaldo;

  const prod = db.produtos.find((p) => (p.id === item.produto_id || p.nome === item.produto_nome) && p.empresa_id === empId);
  if (prod) prod.estoque_atual += item.quantidade;

  appendLocalLog(db, empId, sessao.usuario.username, 'COMANDA_ESTORNO_ITEM', `${alvo.pedido}: -${item.quantidade}x ${item.produto_nome}`);
  saveLocalDb(db);
  return { ok: true, msg: `Item "${item.produto_nome}" removido e estornado ao estoque!` };
}


export async function arquivarComandasQuitadasOuVazias(
  sessao: SessaoAtiva
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const agora = new Date().toISOString();

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { data: abertas } = await client
      .from('comandas')
      .select('id,total,pago,saldo')
      .eq('empresa_id', empId)
      .eq('status', 'ABERTA');
    const idsArquivar = ((abertas || []) as Array<{ id: string; total: number; pago: number; saldo: number }>)
      .filter((c) => c.saldo <= 0.009 || c.total <= 0)
      .map((c) => c.id);

    if (idsArquivar.length === 0) {
      return { ok: true, msg: 'Nenhuma comanda quitada ou zerada para arquivar.' };
    }
    await client
      .from('comandas')
      .update({ status: 'PAGA', data_fechamento: agora, updated_at: agora })
      .in('id', idsArquivar);
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `${idsArquivar.length} comanda(s) arquivada(s) com sucesso!` };
  }

  const db = loadLocalDb();
  let count = 0;
  for (const c of db.comandas) {
    if (c.empresa_id === empId && c.status === 'ABERTA' && (c.saldo <= 0.009 || c.total <= 0)) {
      c.status = 'PAGA';
      c.data_fechamento = agora;
      count += 1;
    }
  }
  saveLocalDb(db);
  return { ok: true, msg: `${count} comanda(s) quitada(s)/zerada(s) arquivada(s)!` };
}


export async function abrirComandaComItens(
  sessao: SessaoAtiva,
  clienteNome: string,
  itens: ItemCarrinho[],
  permitirEstoqueNegativo = false,
  mesa = ''
): Promise<{ ok: boolean; msg: string; comanda?: Comanda }> {
  if (itens.length === 0) {
    return { ok: false, msg: 'Adicione itens ao carrinho antes de abrir a comanda.' };
  }

  const empId = sessao.unidadeAtivaId;
  const perfil = String(sessao.usuario.perfil || '').toUpperCase();
  const podeAlterarValor = perfil === 'ADMIN' || perfil === 'DONO';
  const mapaPrecoCmd = new Map<string, number>();
  const nomeChaveCmd = normalizarNomeClienteChave(clienteNome);
  const ehGenericoCmd = !nomeChaveCmd || nomeChaveCmd === 'balcao' || nomeChaveCmd === 'cliente balcao';

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    if (!isNavegadorOnline()) {
      enfileirarOperacaoOffline(empId, 'ABRIR_COMANDA', {
        clienteNome,
        itens,
        permitirEstoqueNegativo
      });
      return {
        ok: true,
        msg: '📴 Sem internet: comanda salva na fila offline e será sincronizada automaticamente!'
      };
    }
    if (!ehGenericoCmd) {
      const { data: cmdsExist } = await client
        .from('comandas')
        .select('id,pedido,cliente,status')
        .eq('empresa_id', empId);
      const abertaDup = ((cmdsExist || []) as Array<{ id: string; pedido?: string; cliente?: string; status?: string }>).find(
        (c) =>
          String(c.status || '').trim().toUpperCase() === 'ABERTA' &&
          normalizarNomeClienteChave(c.cliente || '') === nomeChaveCmd
      );
      if (abertaDup) {
        return {
          ok: false,
          msg: `Já existe uma comanda aberta (#${abertaDup.pedido || abertaDup.id}) para o cliente "${abertaDup.cliente}".`
        };
      }
    }
    const ids = Array.from(new Set(itens.map((i) => i.produto.id)));
    const { data: prodsDb } = await client
      .from('produtos')
      .select('id,estoque_atual,preco_venda')
      .eq('empresa_id', empId)
      .in('id', ids);
    const mapaEst = new Map<string, number>();
    ((prodsDb || []) as Array<{ id: string; estoque_atual: number; preco_venda: number }>).forEach((r) => {
      mapaEst.set(r.id, Number(r.estoque_atual) || 0);
      mapaPrecoCmd.set(r.id, Number(r.preco_venda) || 0);
    });
    if (!permitirEstoqueNegativo) {
      for (const item of itens) {
        const disp = mapaEst.has(item.produto.id)
          ? (mapaEst.get(item.produto.id) as number)
          : Number(item.produto.estoque_atual) || 0;
        if (item.quantidade > disp) {
          return {
            ok: false,
            msg: `Abertura bloqueada: "${item.produto.nome}" possui apenas ${disp} un em estoque!`
          };
        }
      }
    }
  } else if (!permitirEstoqueNegativo) {
    const dbCheck = loadLocalDb();
    for (const item of itens) {
      const prod = dbCheck.produtos.find((p) => p.id === item.produto.id && p.empresa_id === empId);
      const disp = prod ? Number(prod.estoque_atual) || 0 : 0;
      if (item.quantidade > disp) {
        return {
          ok: false,
          msg: `Abertura bloqueada: "${item.produto.nome}" possui apenas ${disp} un em estoque!`
        };
      }
    }
  }

  const nomeFinal = clienteNome.trim() || 'Balcão';
  const aberta = await abrirComanda(sessao, nomeFinal, mesa);
  if (!aberta.ok || !aberta.comanda) {
    if (client && isErroRedeOffline(aberta.msg)) {
      enfileirarOperacaoOffline(empId, 'ABRIR_COMANDA', {
        clienteNome,
        itens,
        permitirEstoqueNegativo
      });
      return {
        ok: true,
        msg: '📴 Sem internet: comanda salva na fila offline e será sincronizada automaticamente!'
      };
    }
    return aberta;
  }

  for (const item of itens) {
    const precoCatalogo = mapaPrecoCmd.get(item.produto.id) ?? item.produto.preco_venda;
    const prodReal: Produto = { ...item.produto, preco_venda: precoCatalogo };
    const resItem = await adicionarItemComanda(
      sessao,
      aberta.comanda.id,
      prodReal,
      item.quantidade,
      podeAlterarValor ? item.produto.preco_venda : precoCatalogo,
      permitirEstoqueNegativo
    );
    if (!resItem.ok) {
      return {
        ok: false,
        msg: `Comanda ${aberta.comanda.pedido} aberta, mas falhou ao lançar "${item.produto.nome}": ${resItem.msg}`,
        comanda: aberta.comanda
      };
    }
  }

  return {
    ok: true,
    msg: `Comanda ${aberta.comanda.pedido} (${nomeFinal}) aberta com ${itens.length} item(ns)!`,
    comanda: aberta.comanda
  };
}

