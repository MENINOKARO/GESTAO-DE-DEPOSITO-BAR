import type {
  DeliveryPedido,
  FormaPagamento,
  ItemCarrinho,
  SessaoAtiva,
  StatusDelivery
} from '../../types/domain';
import {
  formatarDataHoraBr,
  formatarMoeda,
  formatarPadraoEscrita,
  gerarId
} from '../../utils/formatters';
import { enviarMensagemTelegram } from '../telegramService';
import { registrarErroOperacional } from '../loggerService';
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
  formatarCodigoPedidoPadrao,
  gerarProximoIdContasReceber,
  normalizarNomeClienteChave,
  normalizarTelefoneDigitos,
  carregarConfigsExtrasLocal
} from './sharedRepoHelpers';
import {
  calcularDescontoDinheiro,
  distribuirDescontoNosItens
} from '../../utils/descontoDinheiro';
import {
  enfileirarOperacaoOffline,
  isErroRedeOffline,
  isNavegadorOnline
} from '../offlineSyncService';
import {
  registrarOuAcumularTaxaEntregaMotoboy
} from './financeiroRepo';
import {
  validarLimiteFiadoCliente
} from './clientesEquipeRepo';

export async function criarPedidoDelivery(
  sessao: SessaoAtiva,
  dados: {
    cliente: string;
    telefone: string;
    endereco: string;
    taxaEntrega: number;
    formaPagamento: FormaPagamento;
    entregador: string;
    observacoes: string;
    itens: ItemCarrinho[];
    descontoPct?: number;
  },
  permitirEstoqueNegativo = false
): Promise<{ ok: boolean; msg: string; pedido?: DeliveryPedido }> {
  const empId = sessao.unidadeAtivaId;
  if (!dados.cliente.trim() || !dados.endereco.trim() || dados.itens.length === 0) {
    return { ok: false, msg: 'Informe cliente, endereço e pelo menos 1 item.' };
  }

  const nomeChaveDel = normalizarNomeClienteChave(dados.cliente);
  const telDigitosDel = normalizarTelefoneDigitos(dados.telefone);
  const ehGenericoDel = !nomeChaveDel || nomeChaveDel === 'balcao' || nomeChaveDel === 'cliente balcao';

  const client = getTenantSupabaseClient(sessao);
  const perfil = String(sessao.usuario.perfil || '').toUpperCase();
  const podeAlterarValor = perfil === 'ADMIN' || perfil === 'DONO';
  const mapaPrecoDel = new Map<string, number>();

  if (client) {
    if (!isNavegadorOnline()) {
      enfileirarOperacaoOffline(empId, 'CRIAR_PEDIDO_DELIVERY', {
        dados,
        permitirEstoqueNegativo
      });
      return {
        ok: true,
        msg: '📴 Sem internet: pedido salvo na fila offline e será sincronizado automaticamente!'
      };
    }
    const { data: delsExist } = await client
      .from('delivery')
      .select('id,pedido,cliente,telefone,status')
      .eq('empresa_id', empId);
    const delDup = ((delsExist || []) as Array<{ id: string; pedido?: string; cliente?: string; telefone?: string; status?: string }>).find(
      (p) => {
        const st = String(p.status || '').toUpperCase();
        if (st === 'ENTREGUE' || st === 'CANCELADO') return false;
        const mesmoNome = !ehGenericoDel && normalizarNomeClienteChave(p.cliente || '') === nomeChaveDel;
        const mesmoTel = Boolean(telDigitosDel) && normalizarTelefoneDigitos(p.telefone) === telDigitosDel;
        return mesmoNome || mesmoTel;
      }
    );
    if (delDup) {
      return {
        ok: false,
        msg: `Já existe um pedido Delivery em andamento (#${delDup.pedido || delDup.id}) para "${delDup.cliente}".`
      };
    }
    const ids = Array.from(new Set(dados.itens.map((i) => i.produto.id)));
    const { data: prodsDb } = await client
      .from('produtos')
      .select('id,estoque_atual,preco_venda')
      .eq('empresa_id', empId)
      .in('id', ids);
    const mapaEst = new Map<string, number>();
    ((prodsDb || []) as Array<{ id: string; estoque_atual: number; preco_venda: number }>).forEach((r) => {
      mapaEst.set(r.id, Number(r.estoque_atual) || 0);
      mapaPrecoDel.set(r.id, Number(r.preco_venda) || 0);
    });
    if (!permitirEstoqueNegativo) {
      for (const i of dados.itens) {
        const disp = mapaEst.has(i.produto.id)
          ? (mapaEst.get(i.produto.id) as number)
          : Number(i.produto.estoque_atual) || 0;
        if (i.quantidade > disp) {
          return {
            ok: false,
            msg: `Delivery bloqueado: "${i.produto.nome}" possui apenas ${disp} un em estoque!`
          };
        }
      }
    }
  } else if (!client && !permitirEstoqueNegativo) {
    const dbCheck = loadLocalDb();
    for (const i of dados.itens) {
      const pDb = dbCheck.produtos.find((p) => p.id === i.produto.id && p.empresa_id === empId);
      const disp = pDb ? Number(pDb.estoque_atual) || 0 : 0;
      if (i.quantidade > disp) {
        return {
          ok: false,
          msg: `Delivery bloqueado: "${i.produto.nome}" possui apenas ${disp} un em estoque!`
        };
      }
    }
  }

  const agora = new Date().toISOString();
  const limiteDesconto = Number(carregarConfigsExtrasLocal(empId).descontoMaximoDinheiroPct) || 0;
  const itensBaseDel = dados.itens.map((i) => ({
    item: i,
    quantidade: i.quantidade,
    precoUnitario: podeAlterarValor
      ? i.produto.preco_venda
      : mapaPrecoDel.get(i.produto.id) ?? i.produto.preco_venda
  }));
  const brutoDel = itensBaseDel.reduce((acc, x) => acc + x.quantidade * x.precoUnitario, 0);
  const descDel = calcularDescontoDinheiro(
    brutoDel,
    dados.formaPagamento,
    Number(dados.descontoPct) || 0,
    limiteDesconto
  );
  const itensNorm = distribuirDescontoNosItens(itensBaseDel, descDel.descontoValor).map((x) => ({
    id: gerarId('DIT'),
    produto_id: x.item.produto.id,
    produto_nome: x.item.produto.nome,
    quantidade: x.quantidade,
    preco_unitario: x.precoUnitarioLiquido,
    subtotal: x.valorTotalLiquido,
    hora: agora
  }));

  const valorProdutos = Number(
    itensNorm.reduce((acc, i) => acc + i.subtotal, 0).toFixed(2)
  );
  const taxa = Math.max(0, Number(dados.taxaEntrega) || 0);
  const total = Number((valorProdutos + taxa).toFixed(2));
  const pedidoId = await gerarProximoIdSequencial(client, 'delivery', 'DEL', empId, 4);
  let pedidoNum = '1';
  if (client) {
    const { data: delsExistentes } = await client
      .from('delivery')
      .select('pedido')
      .eq('empresa_id', empId);
    pedidoNum = calcularProximoNumeroSequencial(
      ((delsExistentes || []) as Array<{ pedido?: string }>).map((r) => r.pedido)
    );
  } else {
    const dbSeq = loadLocalDb();
    pedidoNum = calcularProximoNumeroSequencial(
      (dbSeq.delivery || []).filter((d) => d.empresa_id === empId).map((d) => d.pedido)
    );
  }

  const novoPedido: DeliveryPedido = {
    id: pedidoId,
    empresa_id: empId,
    pedido: pedidoNum,
    cliente: formatarPadraoEscrita(dados.cliente),
    telefone: dados.telefone.trim(),
    endereco: formatarPadraoEscrita(dados.endereco),
    status: 'PENDENTE',
    valor_produtos: valorProdutos,
    taxa_entrega: taxa,
    total,
    forma_pagamento: dados.formaPagamento,
    entregador: dados.entregador.trim(),
    observacoes: dados.observacoes.trim(),
    data_hora: agora,
    itens: itensNorm
  };

  if (client) {
    const { itens: _omit, ...row } = novoPedido;
    void _omit;
    let { error } = await client.from('delivery').insert(row);
    if (error && (error.code === '23505' || String(error.message).includes('23505'))) {
      pedidoNum = String(parseInt(pedidoNum, 10) + 1);
      novoPedido.pedido = pedidoNum;
      const retryDel = await client.from('delivery').insert({ ...row, pedido: pedidoNum });
      error = retryDel.error;
    }
    if (error) {
      if (isErroRedeOffline(error.message)) {
        enfileirarOperacaoOffline(empId, 'CRIAR_PEDIDO_DELIVERY', {
          dados,
          permitirEstoqueNegativo
        });
        return {
          ok: true,
          msg: '📴 Sem internet: pedido salvo na fila offline e será sincronizado automaticamente!'
        };
      }
      return { ok: false, msg: error.message };
    }

    await client.from('delivery_itens').insert(
      itensNorm.map((it) => ({
        id: it.id,
        empresa_id: empId,
        delivery_id: pedidoId,
        pedido: pedidoNum,
        produto_nome: it.produto_nome,
        quantidade: it.quantidade,
        preco_unitario: it.preco_unitario,
        subtotal: it.subtotal,
        hora: it.hora
      }))
    );
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Pedido #${pedidoNum} criado!`, pedido: novoPedido };
  }

  const db = loadLocalDb();
  if (!db.delivery) db.delivery = [];
  db.delivery.unshift(novoPedido);
  appendLocalLog(db, empId, sessao.usuario.username, 'DELIVERY_CRIADO', `${pedidoNum} — ${novoPedido.cliente} (${formatarMoeda(total)})`);
  saveLocalDb(db);
  return { ok: true, msg: `Pedido ${pedidoNum} criado com sucesso!`, pedido: novoPedido };
}


export async function notificarStatusDeliveryCliente(
  sessao: SessaoAtiva,
  pedido: DeliveryPedido,
  novoStatus: StatusDelivery,
  entregadorNome?: string
): Promise<void> {
  if (novoStatus !== 'EM_ROTA' && novoStatus !== 'ENTREGUE') return;
  const empId = sessao.unidadeAtivaId;
  const nomeEmp = sessao.empresa.nome || 'Nossa Loja';
  const extratoEntrega =
    novoStatus === 'ENTREGUE'
      ? `${nomeEmp}\n` +
        `${sessao.empresa.telefone ? `Tel: ${sessao.empresa.telefone}\n` : ''}` +
        `${sessao.empresa.cidade ? `End: ${sessao.empresa.cidade}\n` : ''}` +
        `${sessao.empresa.cnpj ? `CNPJ: ${sessao.empresa.cnpj}\n` : ''}` +
        `------------------------------------------\n` +
        `PEDIDO DELIVERY #${pedido.pedido}\n` +
        `${formatarDataHoraBr(pedido.data_hora)}\n` +
        `------------------------------------------\n` +
        `Cliente: ${pedido.cliente}\n` +
        `${pedido.telefone ? `Tel: ${pedido.telefone}\n` : ''}` +
        `${pedido.endereco ? `End: ${pedido.endereco}\n` : ''}` +
        `------------------------------------------\n` +
        `${(pedido.itens || []).map((it) => `${it.quantidade}x ${it.produto_nome} - ${formatarMoeda(it.subtotal)}`).join('\n') || 'Itens do pedido'}\n` +
        `------------------------------------------\n` +
        `Subtotal: ${formatarMoeda(Number(pedido.valor_produtos) || Number(pedido.total) - (Number(pedido.taxa_entrega) || 0))}\n` +
        `Taxa Entrega: ${formatarMoeda(Number(pedido.taxa_entrega) || 0)}\n` +
        `TOTAL: ${formatarMoeda(pedido.total)}\n` +
        `Pagamento: ${pedido.forma_pagamento}\n` +
        `------------------------------------------\n` +
        `Sistema desenvolvido por MeninoKaro Tecnologia`
      : '';

  const msg =
    novoStatus === 'EM_ROTA'
      ? `🛵 *Seu pedido #${pedido.pedido} saiu para entrega!*\n` +
        `${entregadorNome ? `👤 Entregador: *${entregadorNome}*\n` : ''}` +
        `📍 Endereço: ${pedido.endereco || 'informado no pedido'}\n\n` +
        `Em instantes chegará até você! — *${nomeEmp}*`
      : `${extratoEntrega}\n\n` +
        `✅ *Pedido #${pedido.pedido} entregue!*\n` +
        `Muito obrigado pela confiança e preferência!\n\n` +
        `⭐ *De 1 a 5, como foi seu atendimento hoje?*\n` +
        `Responda com a nota e, se quiser, um comentário (ex.: *5 Gostei muito do serviço*).`;

  try {
    const client = getTenantSupabaseClient(sessao);
    let canalOrigem: 'telegram' | 'evolution' | '' = '';
    let destinoId = '';

    if (client) {
      const { data: origRow } = await client
        .from('config')
        .select('valor')
        .eq('chave', `DELIVERY_ORIGEM_${pedido.id}`)
        .maybeSingle();
      if (origRow?.valor) {
        const parsed = JSON.parse(String(origRow.valor)) as { canal?: string; chatId?: string };
        if (parsed.canal === 'telegram' && parsed.chatId) {
          canalOrigem = 'telegram';
          destinoId = parsed.chatId;
        } else if (parsed.canal === 'evolution' && parsed.chatId) {
          canalOrigem = 'evolution';
          destinoId = parsed.chatId;
        }
      }
    }

    if (canalOrigem === 'telegram' && destinoId) {
      const tok = String(sessao.empresa.telegram_bot_token || '').trim();
      if (tok) {
        await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: destinoId,
            text: msg.replace(/\*/g, ''),
            parse_mode: 'HTML'
          })
        });
        return;
      }
    }

    // WhatsApp via Evolution API (canal evolution ou telefone cadastrado no pedido)
    const numLimpo = (destinoId ? destinoId.replace(/@.*/, '') : String(pedido.telefone || '').replace(/\D/g, ''));
    if (numLimpo) {
      const evoUrl = localStorage.getItem(`gn360_evo_url_${empId}`) || '';
      const evoInst = localStorage.getItem(`gn360_evo_inst_${empId}`) || '';
      const evoKey = localStorage.getItem(`gn360_evo_key_${empId}`) || '';
      if (evoUrl && evoInst && evoKey) {
        const numero = destinoId.endsWith('@lid')
          ? destinoId
          : numLimpo.startsWith('55')
            ? numLimpo
            : `55${numLimpo}`;
        await fetch(`${evoUrl.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(evoInst)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: evoKey },
          body: JSON.stringify({ number: numero, text: msg })
        });
      }
    }
  } catch (err) {
    registrarErroOperacional('dataRepository.notificarStatusDeliveryCliente', err, undefined, 'aviso');
    // non-blocking
  }
}


export async function notificarEquipePedidoProntoKds(
  sessao: SessaoAtiva,
  tipo: 'COMANDA' | 'DELIVERY',
  codigo: string,
  clienteNome: string
): Promise<void> {
  try {
    const icone = tipo === 'COMANDA' ? '🍺' : '🛵';
    const destino = tipo === 'COMANDA' ? 'Balcão / Garçom' : 'Expedição / Entregador';
    const msg = `${icone} <b>PEDIDO PRONTO NO PREPARO!</b>\n📌 <b>${tipo} #${codigo}</b>\n👤 Cliente: <b>${clienteNome}</b>\n➡️ Direcionar para: <b>${destino}</b>`;
    await enviarMensagemTelegram(sessao.empresa, msg);
  } catch (err) {
    registrarErroOperacional('dataRepository.notificarEquipePedidoProntoKds', err, undefined, 'aviso');
    // non-blocking
  }
}


export async function atualizarStatusDelivery(
  sessao: SessaoAtiva,
  pedido: DeliveryPedido,
  novoStatus: StatusDelivery,
  entregadorNovo?: string
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const agora = new Date().toISOString();
  const entregadorFinal = entregadorNovo !== undefined && entregadorNovo.trim() ? entregadorNovo.trim() : pedido.entregador;

  if (novoStatus === 'ENTREGUE' && pedido.status !== 'ENTREGUE' && pedido.forma_pagamento === 'Fiado') {
    const valLim = await validarLimiteFiadoCliente(sessao, pedido.cliente, Number(pedido.total) || 0);
    if (!valLim.ok) return { ok: false, msg: valLim.msg || 'Limite de fiado excedido.' };
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('delivery')
      .update({ status: novoStatus, entregador: entregadorFinal, updated_at: agora })
      .eq('id', pedido.id)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };

    if (novoStatus === 'ENTREGUE' && pedido.status !== 'ENTREGUE') {
      for (const item of pedido.itens) {
        const { data: prodRow } = await client
          .from('produtos')
          .select('id,estoque_atual')
          .eq('empresa_id', empId)
          .eq('nome', item.produto_nome)
          .single();
        if (prodRow) {
          const novoEst = Math.max(0, (Number((prodRow as { estoque_atual: number }).estoque_atual) || 0) - item.quantidade);
          await client
            .from('produtos')
            .update({ estoque_atual: novoEst, updated_at: agora })
            .eq('id', (prodRow as { id: string }).id)
            .eq('empresa_id', empId);
        }
        await client.from('vendas').insert({
          id: gerarId('VN'),
          empresa_id: empId,
          data_hora: agora,
          produto_id: prodRow ? (prodRow as { id: string }).id : item.produto_id || '',
          produto_nome: item.produto_nome,
          quantidade: item.quantidade,
          valor_unitario: item.preco_unitario,
          valor_total: item.subtotal,
          forma_pagamento: pedido.forma_pagamento,
          origem: 'Delivery',
          pedido_id: formatarCodigoPedidoPadrao('D', pedido.pedido),
          cliente_nome: pedido.cliente,
          vendedor: sessao.usuario.username
        });
      }

      const taxa = Number(pedido.taxa_entrega) || 0;

      if (pedido.forma_pagamento === 'Fiado') {
        const idCrDel = await gerarProximoIdContasReceber(client, empId);
        await client.from('contas_a_receber').insert({
          id: idCrDel,
          empresa_id: empId,
          data: agora,
          cliente: pedido.cliente,
          descricao: `Delivery Fiado ${formatarCodigoPedidoPadrao('D', pedido.pedido)}`,
          valor: pedido.total,
          status: 'PENDENTE',
          comanda_origem: formatarCodigoPedidoPadrao('D', pedido.pedido)
        });
        if (taxa > 0) {
          await registrarOuAcumularTaxaEntregaMotoboy(
            client,
            empId,
            entregadorFinal,
            pedido.pedido,
            taxa,
            agora
          );
        }
      } else {
        await client.from('caixa').insert({
          id: gerarId('CX'),
          empresa_id: empId,
          data_hora: agora,
          tipo: 'ENTRADA',
          valor: Number(pedido.total) || 0,
          forma_pagamento: pedido.forma_pagamento,
          descricao: `Delivery ${pedido.pedido} (${pedido.cliente})`,
          operador: sessao.usuario.username,
          origem: 'Delivery'
        });

        if (taxa > 0) {
          await registrarOuAcumularTaxaEntregaMotoboy(
            client,
            empId,
            entregadorFinal,
            pedido.pedido,
            taxa,
            agora
          );
        }
      }
    }
    notificarPlanilhaPosMutacao(sessao);
    void notificarStatusDeliveryCliente(sessao, pedido, novoStatus, entregadorFinal);
    return { ok: true, msg: `Pedido ${pedido.pedido} atualizado para ${novoStatus}.` };
  }

  const db = loadLocalDb();
  const alvo = (db.delivery || []).find((d) => d.id === pedido.id && d.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Pedido delivery não encontrado.' };

  const jaEntregue = alvo.status === 'ENTREGUE';
  alvo.status = novoStatus;
  if (entregadorNovo !== undefined && entregadorNovo.trim()) {
    alvo.entregador = entregadorNovo.trim();
  }

  if (novoStatus === 'ENTREGUE' && !jaEntregue) {
    for (const item of alvo.itens) {
      const prod = db.produtos.find((p) => p.nome === item.produto_nome && p.empresa_id === empId);
      if (prod) prod.estoque_atual = Math.max(0, prod.estoque_atual - item.quantidade);

      db.vendas.unshift({
        id: gerarId('VN'),
        empresa_id: empId,
        data_hora: agora,
        produto_id: prod ? prod.id : '',
        produto_nome: item.produto_nome,
        quantidade: item.quantidade,
        valor_unitario: item.preco_unitario,
        valor_total: item.subtotal,
        forma_pagamento: alvo.forma_pagamento,
        origem: 'Delivery',
        pedido_id: alvo.pedido,
        cliente_nome: alvo.cliente,
        vendedor: sessao.usuario.username
      });
    }
    const taxaLocal = Number(alvo.taxa_entrega) || 0;
    const ehDinheiroLocal = String(alvo.forma_pagamento || '').trim().toLowerCase() === 'dinheiro';

    if (alvo.forma_pagamento === 'Fiado') {
      db.contasReceber.unshift({
        id: gerarId('REC'),
        empresa_id: empId,
        data: agora,
        cliente: alvo.cliente,
        descricao: `Delivery Fiado ${alvo.pedido}`,
        valor: alvo.total,
        status: 'PENDENTE',
        comanda_origem: alvo.pedido
      });
      if (taxaLocal > 0) {
        await registrarOuAcumularTaxaEntregaMotoboy(
          null,
          empId,
          alvo.entregador || '',
          alvo.pedido,
          taxaLocal,
          agora,
          db
        );
      }
    } else {
      db.caixa.unshift({
        id: gerarId('CX'),
        empresa_id: empId,
        data_hora: agora,
        tipo: 'ENTRADA',
        valor: Number(alvo.total) || 0,
        forma_pagamento: alvo.forma_pagamento,
        descricao: `Delivery ${alvo.pedido} (${alvo.cliente})`,
        operador: sessao.usuario.username,
        origem: 'Delivery'
      });

      if (taxaLocal > 0) {
        await registrarOuAcumularTaxaEntregaMotoboy(
          null,
          empId,
          entregadorFinal,
          alvo.pedido,
          taxaLocal,
          agora,
          db
        );
      }

      if (!ehDinheiroLocal && taxaLocal > 0) {
        await registrarOuAcumularTaxaEntregaMotoboy(
          null,
          empId,
          alvo.entregador || '',
          alvo.pedido,
          taxaLocal,
          agora,
          db
        );
      }
    }
  }

  appendLocalLog(db, empId, sessao.usuario.username, 'DELIVERY_STATUS', `${alvo.pedido} -> ${novoStatus}`);
  saveLocalDb(db);
  return { ok: true, msg: `Pedido ${alvo.pedido} movido para ${novoStatus}!` };
}

// ====================================================================
// 10. CONFERÊNCIA DE CAIXA & FECHAMENTO FISCAL (PAINEL INTELIGENTE)
// ====================================================================

