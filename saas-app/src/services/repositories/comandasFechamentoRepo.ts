import type {
  Comanda,
  ComandaItem,
  FormaPagamento,
  SessaoAtiva
} from '../../types/domain';
import {
  formatarMoeda,
  gerarId
} from '../../utils/formatters';
import { enviarMensagemTelegram } from '../telegramService';
import { loadLocalDb, saveLocalDb, appendLocalLog } from './localDbSeed';
import {
  notificarPlanilhaPosMutacao, getTenantSupabaseClient, formatarCodigoPedidoPadrao,
  gerarProximoIdContasReceber, carregarConfigsExtrasLocal
} from './sharedRepoHelpers';
import { registrarOuAcumularComissaoVendedor10 } from './financeiroRepo';
import { validarLimiteFiadoCliente } from './clientesEquipeRepo';
import { calcularDescontoDinheiro, montarVendasComandaLiquidas } from '../../utils/descontoDinheiro';

export async function receberEFecharComanda(
  sessao: SessaoAtiva,
  comanda: Comanda,
  formaPagamento: FormaPagamento,
  observacaoOutro?: string,
  taxaServico10 = 0,
  descontoPct = 0
): Promise<{ ok: boolean; msg: string }> {
  if (comanda.status === 'PAGA') {
    return { ok: false, msg: `Comanda #${comanda.pedido} já foi quitada anteriormente.` };
  }
  const empId = sessao.unidadeAtivaId;
  const agora = new Date().toISOString();
  const baseReceber = comanda.saldo > 0 ? comanda.saldo : comanda.total;
  const limiteDesconto = Number(carregarConfigsExtrasLocal(empId).descontoMaximoDinheiroPct) || 0;
  const descRes = calcularDescontoDinheiro(baseReceber, formaPagamento, descontoPct, limiteDesconto);
  const taxa10 = Math.max(0, Number(taxaServico10) || 0);
  const valorReceber = Number((descRes.totalComDesconto + taxa10).toFixed(2));
  if (formaPagamento === 'Fiado' && valorReceber > 0) {
    const valLim = await validarLimiteFiadoCliente(sessao, comanda.cliente, valorReceber);
    if (!valLim.ok) return { ok: false, msg: valLim.msg || 'Limite de fiado excedido.' };
  }

  const obsOutroLimpa = (observacaoOutro || '').trim();
  if (formaPagamento === 'Outro' && valorReceber > 0 && !obsOutroLimpa) {
    return { ok: false, msg: 'Informe a observação explicando o uso da forma de pagamento "Outro".' };
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    await client
      .from('comandas')
      .update({
        status: 'PAGA',
        pago: comanda.total,
        saldo: 0,
        data_fechamento: agora,
        updated_at: agora
      })
      .eq('id', comanda.id)
      .eq('empresa_id', empId);

      // Registra os itens da comanda na tabela de vendas (sem duplicar caso já existam)
      const { data: vendasExistentes } = await client
        .from('vendas')
        .select('id')
        .eq('empresa_id', empId)
        .eq('pedido_id', String(comanda.pedido));
      if (!vendasExistentes || vendasExistentes.length === 0) {
        let itensCmd = comanda.itens || [];
        if (itensCmd.length === 0) {
          const { data: itensDb } = await client
            .from('comanda_itens')
            .select('id,comanda_id,produto_id,produto_nome,quantidade,preco_unitario,subtotal,hora')
            .eq('empresa_id', empId)
            .eq('comanda_id', comanda.id);
          itensCmd = (itensDb || []) as ComandaItem[];
        }
        if (itensCmd.length > 0) {
          const rowsVendas = montarVendasComandaLiquidas({
            itens: itensCmd,
            descontoValor: descRes.descontoValor,
            empresaId: empId,
            agora,
            formaPagamento,
            pedidoId: formatarCodigoPedidoPadrao('C', comanda.pedido),
            clienteNome: comanda.cliente,
            vendedor: sessao.usuario.username,
            gerarIdFn: gerarId
          }).map((r) => ({ ...r, produto_id: r.produto_id || null }));
          await client.from('vendas').insert(rowsVendas);
        }
      }

      if (valorReceber > 0) {
        if (formaPagamento === 'Fiado') {
          const idCr = await gerarProximoIdContasReceber(client, empId);
          await client.from('contas_a_receber').insert({
            id: idCr,
            empresa_id: empId,
            data: agora,
            cliente: comanda.cliente,
            descricao: `Comanda Fiado ${formatarCodigoPedidoPadrao('C', comanda.pedido)}`,
            valor: valorReceber,
            status: 'PENDENTE',
            comanda_origem: formatarCodigoPedidoPadrao('C', comanda.pedido)
          });
        } else {
          await client.from('caixa').insert({
            id: gerarId('CX'),
            empresa_id: empId,
            data_hora: agora,
            tipo: 'ENTRADA',
            valor: valorReceber,
            forma_pagamento: formaPagamento,
            descricao: `Fechamento Comanda #${comanda.pedido} (${comanda.cliente}) [${formaPagamento}${descRes.descontoValor > 0 ? ` | Desconto ${descRes.descontoPctAplicado}%` : ''}${taxa10 > 0 ? ` | +10% Serv: ${formatarMoeda(taxa10)}` : ''}${obsOutroLimpa ? ` | Obs: ${obsOutroLimpa}` : ''}]`,
            operador: sessao.usuario.username,
            origem: 'Comanda'
          });
          if (taxa10 > 0) {
            await registrarOuAcumularComissaoVendedor10(
              client,
              empId,
              sessao.usuario.nome || sessao.usuario.username,
              formatarCodigoPedidoPadrao('C', comanda.pedido),
              taxa10,
              agora
            );
          }
          if (formaPagamento === 'Outro') {
            await client.from('auditoria_logs').insert({
              id: gerarId('LOG'),
              empresa_id: empId,
              usuario: sessao.usuario.username,
              acao: 'PAGAMENTO_OUTRO',
              detalhes: `Comanda #${comanda.pedido} (${comanda.cliente}) | ${formatarMoeda(valorReceber)} | Obs: ${obsOutroLimpa}`,
              canal: 'WEB'
            });
            const empAlvo = sessao.empresa;
            if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
              void enviarMensagemTelegram(
                empAlvo,
                `🏷️ <b>Pagamento em "Outro" — ${empAlvo.nome}</b>\n` +
                  `Comanda: <b>#${comanda.pedido}</b> (${comanda.cliente})\n` +
                  `Valor: <b>${formatarMoeda(valorReceber)}</b>\n` +
                  `Operador: <b>${sessao.usuario.nome}</b>\n` +
                  `Observação: <b>${obsOutroLimpa}</b>\n` +
                  `💡 <i>Apenas o Dono pode converter esta forma de pagamento em Financeiro → Extrato do Caixa.</i>`
              );
            }
          }
        }
      }
      notificarPlanilhaPosMutacao(sessao);
      return { ok: true, msg: `Comanda #${comanda.pedido} fechada!` };
  }

  const db = loadLocalDb();
  const cmd = db.comandas.find((c) => c.id === comanda.id && c.empresa_id === empId);
  if (!cmd) return { ok: false, msg: 'Comanda não encontrada.' };

  cmd.status = 'PAGA';
  cmd.pago = cmd.total;
  cmd.saldo = 0;
  cmd.data_fechamento = agora;

  const jaTemVendaLocal = db.vendas.some(
    (v) => v.empresa_id === empId && String(v.pedido_id || '') === String(cmd.pedido)
  );
  if (!jaTemVendaLocal && cmd.itens.length > 0) {
    const rowsLocal = montarVendasComandaLiquidas({
      itens: cmd.itens,
      descontoValor: descRes.descontoValor,
      empresaId: empId,
      agora,
      formaPagamento,
      pedidoId: String(cmd.pedido),
      clienteNome: cmd.cliente,
      vendedor: sessao.usuario.username,
      gerarIdFn: gerarId
    });
    rowsLocal.reverse().forEach((r) => db.vendas.unshift(r));
  }

  if (valorReceber > 0) {
    if (formaPagamento === 'Fiado') {
      db.contasReceber.unshift({
        id: gerarId('REC'),
        empresa_id: empId,
        data: agora,
        cliente: cmd.cliente,
        descricao: `Comanda Fiado ${cmd.pedido}`,
        valor: valorReceber,
        status: 'PENDENTE',
        comanda_origem: cmd.pedido
      });
    } else {
      db.caixa.unshift({
        id: gerarId('CX'),
        empresa_id: empId,
        data_hora: agora,
        tipo: 'ENTRADA',
        valor: valorReceber,
        forma_pagamento: formaPagamento,
        descricao: `Fechamento Comanda #${cmd.pedido} (${cmd.cliente})`,
        operador: sessao.usuario.username,
        origem: 'Comanda'
      });
    }
  }
  appendLocalLog(db, empId, sessao.usuario.username, 'COMANDA_FECHADA', `${cmd.pedido} (${formatarMoeda(valorReceber)})`);
  saveLocalDb(db);
  return { ok: true, msg: `Comanda ${cmd.pedido} quitada e encerrada!` };
}

// ====================================================================
// 9. MÓDULO DELIVERY
// ====================================================================


export async function registrarPagamentoParcialComanda(
  sessao: SessaoAtiva,
  comanda: Comanda,
  valorPago: number,
  formaPagamento: FormaPagamento,
  observacaoOutro?: string,
  taxaServico10 = 0
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const val = Number(valorPago) || 0;
  const taxa10 = Math.max(0, Number(taxaServico10) || 0);
  const valCaixa = Number((val + taxa10).toFixed(2));
  if (val <= 0) return { ok: false, msg: 'Informe um valor maior que zero para abater.' };
  if (formaPagamento === 'Fiado') {
    const valLim = await validarLimiteFiadoCliente(sessao, comanda.cliente, val);
    if (!valLim.ok) return { ok: false, msg: valLim.msg || 'Limite de fiado excedido.' };
  }

  const obsOutroLimpa = (observacaoOutro || '').trim();
  if (formaPagamento === 'Outro' && !obsOutroLimpa) {
    return { ok: false, msg: 'Informe a observação explicando o uso da forma de pagamento "Outro".' };
  }

  const agora = new Date().toISOString();
  const novoPago = Number((comanda.pago + val).toFixed(2));
  const novoSaldo = Math.max(0, Number((comanda.total - novoPago).toFixed(2)));
  const quitou = novoSaldo <= 0.009;

  const clientParc = getTenantSupabaseClient(sessao);
  if (clientParc) {
    const { error } = await clientParc
      .from('comandas')
        .update({
          pago: novoPago,
          saldo: novoSaldo,
          status: quitou ? 'PAGA' : 'ABERTA',
          data_fechamento: quitou ? agora : null,
          updated_at: agora
        })
        .eq('id', comanda.id)
        .eq('empresa_id', empId);
      if (error) return { ok: false, msg: error.message };

      await clientParc.from('caixa').insert({
        id: gerarId('CX'),
        empresa_id: empId,
        data_hora: agora,
        tipo: 'ENTRADA',
        valor: valCaixa,
        forma_pagamento: formaPagamento,
        descricao: `Abatimento Comanda #${comanda.pedido} (${comanda.cliente}) [${formaPagamento}${taxa10 > 0 ? ` | +10% Serv: ${formatarMoeda(taxa10)}` : ''}${obsOutroLimpa ? ` | Obs: ${obsOutroLimpa}` : ''}]`,
        operador: sessao.usuario.username,
        origem: 'Comanda'
      });
      if (taxa10 > 0) {
        await registrarOuAcumularComissaoVendedor10(
          clientParc,
          empId,
          sessao.usuario.nome || sessao.usuario.username,
          formatarCodigoPedidoPadrao('C', comanda.pedido),
          taxa10,
          agora
        );
      }

      if (formaPagamento === 'Outro') {
        await clientParc.from('auditoria_logs').insert({
          id: gerarId('LOG'),
          empresa_id: empId,
          usuario: sessao.usuario.username,
          acao: 'PAGAMENTO_OUTRO',
          detalhes: `Abatimento Comanda #${comanda.pedido} (${comanda.cliente}) | ${formatarMoeda(val)} | Obs: ${obsOutroLimpa}`,
          canal: 'WEB'
        });
        const empAlvo = sessao.empresa;
        if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
          void enviarMensagemTelegram(
            empAlvo,
            `🏷️ <b>Pagamento Parcial em "Outro" — ${empAlvo.nome}</b>\n` +
              `Comanda: <b>#${comanda.pedido}</b> (${comanda.cliente})\n` +
              `Valor: <b>${formatarMoeda(val)}</b>\n` +
              `Operador: <b>${sessao.usuario.nome}</b>\n` +
              `Observação: <b>${obsOutroLimpa}</b>\n` +
              `💡 <i>Apenas o Dono pode converter esta forma de pagamento em Financeiro → Extrato do Caixa.</i>`
          );
        }
      }

      if (quitou) {
        const { data: vendasExistentes } = await clientParc
          .from('vendas')
          .select('id')
          .eq('empresa_id', empId)
          .eq('pedido_id', String(comanda.pedido));
        if (!vendasExistentes || vendasExistentes.length === 0) {
          let itensCmd = comanda.itens || [];
          if (itensCmd.length === 0) {
            const { data: itensDb } = await clientParc
              .from('comanda_itens')
              .select('id,comanda_id,produto_id,produto_nome,quantidade,preco_unitario,subtotal,hora')
              .eq('empresa_id', empId)
              .eq('comanda_id', comanda.id);
            itensCmd = (itensDb || []) as ComandaItem[];
          }
          if (itensCmd.length > 0) {
            const rowsVendas = itensCmd.map((item) => ({
              id: gerarId('VN'),
              empresa_id: empId,
              data_hora: agora,
              produto_id: item.produto_id || null,
              produto_nome: item.produto_nome,
              quantidade: item.quantidade,
              valor_unitario: item.preco_unitario,
              valor_total: item.subtotal,
              forma_pagamento: formaPagamento,
              origem: 'Comanda' as const,
              pedido_id: String(comanda.pedido),
              cliente_nome: comanda.cliente,
              vendedor: sessao.usuario.username
            }));
            await clientParc.from('vendas').insert(rowsVendas);
          }
        }
      }

      notificarPlanilhaPosMutacao(sessao);
      return {
        ok: true,
        msg: quitou
          ? `Comanda #${comanda.pedido} quitada com sucesso!`
          : `Abatimento de ${formatarMoeda(val)} registrado! Saldo restante: ${formatarMoeda(novoSaldo)}.`
      };
  }

  const db = loadLocalDb();
  const alvo = db.comandas.find((c) => c.id === comanda.id && c.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Comanda não encontrada.' };

  alvo.pago = novoPago;
  alvo.saldo = novoSaldo;
  if (quitou) {
    alvo.status = 'PAGA';
    alvo.data_fechamento = agora;
  }

  db.caixa.unshift({
    id: gerarId('CX'),
    empresa_id: empId,
    data_hora: agora,
    tipo: 'ENTRADA',
    valor: val,
    forma_pagamento: formaPagamento,
    descricao: `Abatimento Comanda #${alvo.pedido} (${alvo.cliente})`,
    operador: sessao.usuario.username,
    origem: 'Comanda'
  });
  appendLocalLog(db, empId, sessao.usuario.username, 'COMANDA_ABATIMENTO', `${alvo.pedido}: ${formatarMoeda(val)}`);
  saveLocalDb(db);
  return {
    ok: true,
    msg: quitou
      ? `Comanda ${alvo.pedido} quitada com sucesso!`
      : `Abatimento de ${formatarMoeda(val)} registrado! Saldo: ${formatarMoeda(novoSaldo)}.`
  };
}

