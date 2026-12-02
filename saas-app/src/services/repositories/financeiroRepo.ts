import type {
  ContaPagar,
  ContaReceber,
  FormaPagamento,
  MovimentoCaixa,
  SessaoAtiva
} from '../../types/domain';
import {
  formatarMoeda,
  gerarId
} from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';
import { salvarArquivoNaPastaLocal } from '../localFolderService';
import { enviarComprovanteDespesaParaDrive } from '../googleDriveMirrorService';
import {
  LocalDatabase,
  loadLocalDb,
  saveLocalDb,
  appendLocalLog
} from './localDbSeed';
import {
  obterWebappUrlSyncEmpresa,
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  gerarProximoIdContaPagar,
  formatarCodigoPedidoPadrao,
  gerarProximoIdContasReceber
} from './sharedRepoHelpers';

export async function cadastrarContaPagar(
  sessao: SessaoAtiva,
  dados: {
    descricao: string;
    fornecedor: string;
    categoria: string;
    valor: number;
    vencimento: string;
    forma_pagamento?: string;
    tipo_despesa?: 'AVULSA' | 'FIXA';
  }
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  const idPadrao = await gerarProximoIdContaPagar(
    client,
    empId,
    dados.fornecedor.trim() || dados.descricao.trim(),
    dados.tipo_despesa
  );
  const conta: ContaPagar = {
    id: idPadrao,
    empresa_id: empId,
    descricao: dados.descricao.trim(),
    fornecedor: dados.fornecedor.trim(),
    categoria: dados.tipo_despesa || dados.categoria.trim() || 'Operacional',
    valor: Number(dados.valor) || 0,
    vencimento: dados.vencimento || new Date().toISOString().slice(0, 10),
    status: 'PENDENTE',
    forma_pagamento: dados.forma_pagamento || 'Boleto'
  };

  if (client) {
    const { error } = await client.from('contas_a_pagar').upsert(conta, { onConflict: 'id' });
    if (error) return { ok: false, msg: error.message };
    notificarPlanilhaPosMutacao(sessao);
    return { ok: true, msg: `Conta a pagar ${conta.id} cadastrada!` };
  }

  const db = loadLocalDb();
  db.contasPagar.unshift({ ...conta, tipo_despesa: dados.tipo_despesa });
  appendLocalLog(db, empId, sessao.usuario.username, 'CONTA_PAGAR_NOVA', `${conta.id} — ${conta.descricao} (${formatarMoeda(conta.valor)})`);
  saveLocalDb(db);
  return { ok: true, msg: `Conta a pagar ${conta.id} cadastrada!` };
}


export function contaPagarEstaCancelada(
  c: Pick<ContaPagar, 'status' | 'forma_pagamento' | 'descricao'>
): boolean {
  return (
    String(c.status || '').toUpperCase().includes('CANCEL') ||
    String(c.forma_pagamento || '').toUpperCase() === 'CANCELADO' ||
    String(c.descricao || '').includes('[CANCELADA:')
  );
}


export function contaPagarEhTaxaEntrega(c: Pick<ContaPagar, 'id' | 'categoria'>): boolean {
  const cat = String(c.categoria || '').toLowerCase();
  return (
    /^TXE-/i.test(String(c.id || '').trim()) ||
    cat.includes('taxa de entrega')
  );
}


export function contaPagarEhComissao(c: Pick<ContaPagar, 'id' | 'categoria'>): boolean {
  const cat = String(c.categoria || '').toLowerCase();
  const id = String(c.id || '').trim();
  return (
    /^COM(?:\s|-|10-)/i.test(id) ||
    cat.includes('comissão 10%') ||
    cat.includes('comissao 10%')
  );
}


export async function registrarOuAcumularComissaoVendedor10(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  vendedorBruto: string,
  comandaCodigo: string,
  valorComissao: number,
  agoraIso: string,
  dbLocal?: LocalDatabase
): Promise<void> {
  const com = Number(valorComissao) || 0;
  if (!(com > 0)) return;
  const nomeLimpo = vendedorBruto.trim().replace(/^Vend\.\s*/i, '') || 'Vendedor';
  const fornecedorVend = `Vend. ${nomeLimpo}`;
  const mNum = String(comandaCodigo || '').match(/(\d+)/);
  const baseComId = mNum ? `COM ${String(Number(mNum[1])).padStart(4, '0')}` : `COM ${comandaCodigo}`;

  if (client) {
    const { data } = await client.from('contas_a_pagar').select('id').eq('empresa_id', empId);
    const idsExistentes = new Set((data || []).map((r: { id: string }) => String(r.id || '').trim().toUpperCase()));
    let novoId = baseComId;
    let seq = 2;
    while (idsExistentes.has(novoId.toUpperCase())) {
      novoId = `${baseComId}-${seq++}`;
    }
    await client.from('contas_a_pagar').insert({
      id: novoId,
      empresa_id: empId,
      descricao: `Comissão 10% — Comanda ${comandaCodigo}`,
      categoria: 'Comissão 10% (Vendedor)',
      fornecedor: fornecedorVend,
      valor: Number(com.toFixed(2)),
      vencimento: agoraIso.slice(0, 10),
      status: 'PENDENTE',
      forma_pagamento: 'Dinheiro'
    });
    return;
  }

  if (!dbLocal) return;
  const idsLocal = new Set(
    dbLocal.contasPagar.filter((x) => x.empresa_id === empId).map((x) => String(x.id || '').trim().toUpperCase())
  );
  let novoId = baseComId;
  let seq = 2;
  while (idsLocal.has(novoId.toUpperCase())) {
    novoId = `${baseComId}-${seq++}`;
  }
  dbLocal.contasPagar.unshift({
    id: novoId,
    empresa_id: empId,
    descricao: `Comissão 10% — Comanda ${comandaCodigo}`,
    categoria: 'Comissão 10% (Vendedor)',
    fornecedor: fornecedorVend,
    valor: Number(com.toFixed(2)),
    vencimento: agoraIso.slice(0, 10),
    status: 'PENDENTE',
    forma_pagamento: 'Dinheiro'
  });
}


export async function registrarOuAcumularTaxaEntregaMotoboy(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string,
  motoboyBruto: string,
  pedidoCodigo: string,
  taxaEntrega: number,
  agoraIso: string,
  dbLocal?: LocalDatabase
): Promise<void> {
  const taxa = Number(taxaEntrega) || 0;
  if (!(taxa > 0)) return;
  const motoboy = motoboyBruto.trim() || 'Motoboy';
  const motoboyKey = motoboy.toLowerCase();

  if (client) {
    const { data } = await client
      .from('contas_a_pagar')
      .select('id,empresa_id,descricao,categoria,fornecedor,valor,vencimento,status,data_pagamento,forma_pagamento')
      .eq('empresa_id', empId);
    const lista = (data || []) as ContaPagar[];
    const pendente = lista.find(
      (c) =>
        /^TXE-/i.test(String(c.id || '')) &&
        c.status !== 'PAGO' &&
        !contaPagarEstaCancelada(c) &&
        String(c.fornecedor || '').trim().toLowerCase() === motoboyKey
    );

    if (pendente) {
      const novoValor = Number(((Number(pendente.valor) || 0) + taxa).toFixed(2));
      const novaDesc = pendente.descricao.includes(pedidoCodigo)
        ? pendente.descricao
        : `${pendente.descricao}, ${pedidoCodigo}`;
      await client
        .from('contas_a_pagar')
        .update({
          valor: novoValor,
          descricao: novaDesc,
          vencimento: agoraIso.slice(0, 10)
        })
        .eq('id', pendente.id)
        .eq('empresa_id', empId);
      return;
    }

    let maxTxe = 0;
    for (const c of lista) {
      const m = String(c.id || '').match(/^TXE-0*(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxTxe) maxTxe = n;
      }
    }
    const novoId = `TXE-${String(maxTxe + 1).padStart(3, '0')}`;
    await client.from('contas_a_pagar').insert({
      id: novoId,
      empresa_id: empId,
      descricao: `Taxa Entrega — ${pedidoCodigo}`,
      categoria: 'Taxa de Entrega',
      fornecedor: motoboy,
      valor: Number(taxa.toFixed(2)),
      vencimento: agoraIso.slice(0, 10),
      status: 'PENDENTE',
      forma_pagamento: 'Dinheiro'
    });
    return;
  }

  if (!dbLocal) return;
  const daEmpresa = dbLocal.contasPagar.filter((x) => x.empresa_id === empId);
  const pendente = daEmpresa.find(
    (c) =>
      /^TXE-/i.test(String(c.id || '')) &&
      c.status !== 'PAGO' &&
      !contaPagarEstaCancelada(c) &&
      String(c.fornecedor || '').trim().toLowerCase() === motoboyKey
  );
  if (pendente) {
    pendente.valor = Number(((Number(pendente.valor) || 0) + taxa).toFixed(2));
    if (!pendente.descricao.includes(pedidoCodigo)) {
      pendente.descricao = `${pendente.descricao}, ${pedidoCodigo}`;
    }
    pendente.vencimento = agoraIso.slice(0, 10);
    return;
  }

  let maxTxe = 0;
  for (const c of daEmpresa) {
    const m = String(c.id || '').match(/^TXE-0*(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxTxe) maxTxe = n;
    }
  }
  const novoId = `TXE-${String(maxTxe + 1).padStart(3, '0')}`;
  dbLocal.contasPagar.unshift({
    id: novoId,
    empresa_id: empId,
    descricao: `Taxa Entrega — ${pedidoCodigo}`,
    categoria: 'Taxa de Entrega',
    fornecedor: motoboy,
    valor: Number(taxa.toFixed(2)),
    vencimento: agoraIso.slice(0, 10),
    status: 'PENDENTE',
    forma_pagamento: 'Dinheiro',
    tipo_despesa: 'AVULSA'
  });
}


export function movimentoCaixaEstaCancelado(
  cx: Pick<MovimentoCaixa, 'forma_pagamento' | 'origem'>
): boolean {
  return (
    String(cx.forma_pagamento || '').toUpperCase() === 'CANCELADO' ||
    String(cx.origem || '').toUpperCase() === 'CANCELADO'
  );
}


export async function cancelarContaPagar(
  sessao: SessaoAtiva,
  conta: ContaPagar,
  motivo: string
): Promise<{ ok: boolean; msg: string }> {
  const perfil = String(sessao.usuario.perfil || '').toUpperCase();
  if (perfil !== 'DONO' && perfil !== 'ADMIN') {
    return { ok: false, msg: 'Apenas Dono e Admin podem cancelar uma conta a pagar.' };
  }
  const motivoLimpo = motivo.trim();
  if (!motivoLimpo) {
    return { ok: false, msg: 'Informe a explicação/motivo do cancelamento.' };
  }
  if (contaPagarEstaCancelada(conta)) {
    return { ok: false, msg: 'Esta conta a pagar já está cancelada.' };
  }
  if (String(conta.status || '').toUpperCase() === 'PAGO') {
    return { ok: false, msg: 'Não é possível cancelar uma conta já paga.' };
  }

  const empId = sessao.unidadeAtivaId;
  const agora = new Date().toISOString();
  const novaDescricao = conta.descricao.includes('[CANCELADA:')
    ? conta.descricao
    : `${conta.descricao} [CANCELADA: ${motivoLimpo}]`;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('contas_a_pagar')
      .update({
        status: 'PAGO',
        forma_pagamento: 'CANCELADO',
        descricao: novaDescricao
      })
      .eq('id', conta.id)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };

    await client.from('caixa').insert({
      id: gerarId('CX'),
      empresa_id: empId,
      data_hora: agora,
      tipo: 'SAIDA',
      valor: Number(conta.valor) || 0,
      forma_pagamento: 'CANCELADO',
      descricao: `CANCELADA (${conta.id}): ${conta.descricao} | Motivo: ${motivoLimpo}`,
      operador: sessao.usuario.username,
      origem: 'CANCELADO'
    });

    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'CONTA_PAGAR_CANCELADA',
      detalhes: `${conta.id} | ${conta.descricao} | ${formatarMoeda(conta.valor)} | Motivo: ${motivoLimpo}`,
      canal: 'WEB'
    });

    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      msg: `Conta "${conta.descricao}" cancelada e registrada no extrato (não contabilizada).`
    };
  }

  const db = loadLocalDb();
  const alvo = db.contasPagar.find((c) => c.id === conta.id && c.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Conta não encontrada.' };
  alvo.status = 'CANCELADO';
  alvo.forma_pagamento = 'CANCELADO';
  alvo.descricao = novaDescricao;

  db.caixa.unshift({
    id: gerarId('CX'),
    empresa_id: empId,
    data_hora: agora,
    tipo: 'SAIDA',
    valor: Number(alvo.valor) || 0,
    forma_pagamento: 'CANCELADO',
    descricao: `CANCELADA (${alvo.id}): ${conta.descricao} | Motivo: ${motivoLimpo}`,
    operador: sessao.usuario.username,
    origem: 'CANCELADO'
  });

  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    'CONTA_PAGAR_CANCELADA',
    `${alvo.id} | ${conta.descricao} | ${formatarMoeda(alvo.valor)} | Motivo: ${motivoLimpo}`
  );
  saveLocalDb(db);
  return {
    ok: true,
    msg: `Conta "${conta.descricao}" cancelada e registrada no extrato (não contabilizada).`
  };
}


export async function pagarContaPagar(
  sessao: SessaoAtiva,
  conta: ContaPagar,
  formaPagamento: FormaPagamento | string,
  comprovante?: { base64: string; mimeType: string; fileName: string } | null
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const agora = new Date().toISOString();
  let comprovanteUrl = '';
  let infoComprovante = '';

  if (comprovante && comprovante.base64) {
    const nomeArq = `${conta.id}_${Date.now()}_${comprovante.fileName}`;
    try {
      const byteStr = atob(comprovante.base64);
      const bytes = new Uint8Array(byteStr.length);
      for (let i = 0; i < byteStr.length; i++) bytes[i] = byteStr.charCodeAt(i);
      const blob = new Blob([bytes], { type: comprovante.mimeType || 'application/octet-stream' });

      const anoMes = `${agora.slice(0, 4)}-${agora.slice(5, 7)}`;
      await salvarArquivoNaPastaLocal(sessao.empresa.nome, 'Despesas', anoMes, nomeArq, blob).catch((err: unknown) => { registrarErroOperacional('dataRepository.operacaoSecundaria', err, undefined, 'aviso'); return null; });

      const drv = await enviarComprovanteDespesaParaDrive(
        empId,
        sessao.empresa.nome,
        nomeArq,
        blob,
        comprovante.mimeType
      ).catch((err) => { registrarErroOperacional('dataRepository.enviarComprovanteDespesaParaDrive', err, undefined, 'aviso'); return { ok: false, fileUrl: '' }; });
      if (drv.ok && drv.fileUrl) {
        comprovanteUrl = drv.fileUrl;
      } else {
        const webAppUrl = obterWebappUrlSyncEmpresa(sessao);
        if (webAppUrl) {
          const resp = await fetch(webAppUrl, {
            method: 'POST',
            redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'UPLOAD_NF_DRIVE',
              empresa_id: empId,
              idCompra: `DESP-${conta.id}`,
              base64: comprovante.base64,
              mimeType: comprovante.mimeType,
              fileName: `Despesas_${nomeArq}`
            })
          }).catch((err) => { registrarErroOperacional('dataRepository.operacaoSecundaria', err, undefined, 'aviso'); return null; });
          if (resp) {
            const j = (await resp.json().catch((err) => { registrarErroOperacional('dataRepository.parseRespostaJson', err, undefined, 'aviso'); return {}; })) as { ok?: boolean; fileUrl?: string };
            if (j.ok && j.fileUrl) comprovanteUrl = j.fileUrl;
          }
        }
      }
      infoComprovante = comprovanteUrl ? ` | Comprovante: ${comprovanteUrl}` : ` | Comprovante local: Despesas/${anoMes}/${nomeArq}`;
    } catch (err) {
      registrarErroOperacional('dataRepository.pagarContaPagar', err, undefined, 'aviso');
      infoComprovante = ` | Comprovante: ${nomeArq}`;
    }
  }

  const novaDescricao = infoComprovante && !String(conta.descricao || '').includes('Comprovante:')
    ? `${conta.descricao}${infoComprovante}`
    : conta.descricao;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('contas_a_pagar')
      .update({
        status: 'PAGO',
        data_pagamento: agora,
        forma_pagamento: formaPagamento,
        descricao: novaDescricao
      })
      .eq('id', conta.id)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };

    const ehTaxa = contaPagarEhTaxaEntrega(conta);
    const descCaixa = ehTaxa
      ? `Pgto Taxa/Comissão ${conta.id} — ${conta.fornecedor || conta.descricao}${infoComprovante}`
      : `Pgto Conta: ${novaDescricao}`;
    await client.from('caixa').insert({
      id: gerarId('CX'),
      empresa_id: empId,
      data_hora: agora,
      tipo: 'SAIDA',
      valor: conta.valor,
      forma_pagamento: formaPagamento,
      descricao: descCaixa,
      operador: sessao.usuario.username,
      origem: ehTaxa ? 'Taxa/Comissão' : 'Financeiro'
    });
    if (infoComprovante) {
      await client.from('auditoria_logs').insert({
        id: gerarId('LOG'),
        empresa_id: empId,
        usuario: sessao.usuario.username,
        acao: 'COMPROVANTE_DESPESA',
        detalhes: `${conta.id} | ${conta.descricao}${infoComprovante}`,
        canal: 'WEB'
      });
    }
    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      msg: ehTaxa
        ? `Pago (${conta.fornecedor || 'Beneficiário'}) e abatido do Caixa!`
        : `Conta "${conta.descricao}" paga${infoComprovante ? ' com comprovante salvo em Despesas' : ''} e saída lançada no Caixa!`
    };
  }

  const db = loadLocalDb();
  const alvo = db.contasPagar.find((c) => c.id === conta.id && c.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Conta não encontrada.' };
  alvo.status = 'PAGO';
  alvo.data_pagamento = agora;
  alvo.forma_pagamento = formaPagamento;
  alvo.descricao = novaDescricao;

  const ehTaxaLocal = contaPagarEhTaxaEntrega(alvo);
  db.caixa.unshift({
    id: gerarId('CX'),
    empresa_id: empId,
    data_hora: agora,
    tipo: 'SAIDA',
    valor: alvo.valor,
    forma_pagamento: formaPagamento,
    descricao: ehTaxaLocal
      ? `Pgto Taxa Entrega ${alvo.id} — ${alvo.fornecedor || alvo.descricao}`
      : `Pgto Conta: ${alvo.descricao}`,
    operador: sessao.usuario.username,
    origem: ehTaxaLocal ? 'Taxa Motoboy' : 'Financeiro'
  });
  appendLocalLog(db, empId, sessao.usuario.username, 'CONTA_PAGA', `${alvo.descricao} (${formatarMoeda(alvo.valor)})`);
  saveLocalDb(db);
  return {
    ok: true,
    msg: ehTaxaLocal
      ? `Taxa ${alvo.id} paga ao motoboy (${alvo.fornecedor || 'Motoboy'}) e abatida do Caixa!`
      : `Conta "${alvo.descricao}" paga e lançada no Caixa!`
  };
}


export async function receberFiado(
  sessao: SessaoAtiva,
  conta: ContaReceber,
  formaPagamento: FormaPagamento,
  valorRecebido?: number
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const agora = new Date().toISOString();
  const saldoAtual = Number(conta.valor) || 0;
  const valorFinal = valorRecebido !== undefined ? Number(valorRecebido) : saldoAtual;

  if (!(valorFinal > 0)) {
    return { ok: false, msg: 'Informe um valor de recebimento maior que zero.' };
  }
  if (valorFinal > saldoAtual + 0.01) {
    return { ok: false, msg: `O valor informado excede o saldo pendente (${formatarMoeda(saldoAtual)}).` };
  }

  const ehQuitacao = valorFinal >= saldoAtual - 0.009;
  const valorLancado = ehQuitacao ? saldoAtual : Number(valorFinal.toFixed(2));
  const restante = ehQuitacao ? 0 : Number((saldoAtual - valorLancado).toFixed(2));

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    if (ehQuitacao) {
        const { error } = await client
          .from('contas_a_receber')
          .update({ status: 'PAGO', data_pagamento: agora, forma_pagamento: formaPagamento })
          .eq('id', conta.id)
          .eq('empresa_id', empId);
        if (error) return { ok: false, msg: error.message };
      } else {
        const { error: updErr } = await client
          .from('contas_a_receber')
          .update({ valor: restante })
          .eq('id', conta.id)
          .eq('empresa_id', empId);
        if (updErr) return { ok: false, msg: updErr.message };

        await client.from('contas_a_receber').insert({
          id: gerarId('REC'),
          empresa_id: empId,
          data: agora,
          cliente: conta.cliente,
          descricao: `Abatimento parcial: ${conta.descricao}`,
          valor: valorLancado,
          status: 'PAGO',
          data_pagamento: agora,
          forma_pagamento: formaPagamento,
          comanda_origem: conta.id
        });
      }

      await client.from('caixa').insert({
        id: gerarId('CX'),
        empresa_id: empId,
        data_hora: agora,
        tipo: 'ENTRADA',
        valor: valorLancado,
        forma_pagamento: formaPagamento,
        descricao: `${ehQuitacao ? 'Recebimento Fiado' : 'Recebimento Parcial Fiado'}: ${conta.cliente}`,
        operador: sessao.usuario.username,
        origem: 'Financeiro'
      });

      await client.from('auditoria_logs').insert({
        id: gerarId('LOG'),
        empresa_id: empId,
        usuario: sessao.usuario.username,
        acao: ehQuitacao ? 'FIADO_RECEBIDO' : 'FIADO_PARCIAL',
        detalhes: `${conta.cliente}: ${formatarMoeda(valorLancado)}${ehQuitacao ? ' (Quitado)' : ` | Restante: ${formatarMoeda(restante)}`}`,
        canal: 'WEB'
      });

      notificarPlanilhaPosMutacao(sessao);
      return {
        ok: true,
        msg: ehQuitacao
          ? `Recebimento integral de ${conta.cliente} (${formatarMoeda(valorLancado)}) lançado no Caixa!`
          : `Abatimento de ${formatarMoeda(valorLancado)} registrado para ${conta.cliente}! Restam ${formatarMoeda(restante)}.`
      };
  }

  const db = loadLocalDb();
  const alvo = db.contasReceber.find((c) => c.id === conta.id && c.empresa_id === empId);
  if (!alvo) return { ok: false, msg: 'Recebível não encontrado.' };

  if (ehQuitacao) {
    alvo.status = 'PAGO';
    alvo.data_pagamento = agora;
    alvo.forma_pagamento = formaPagamento;
  } else {
    alvo.valor = restante;
    db.contasReceber.unshift({
      id: gerarId('REC'),
      empresa_id: empId,
      data: agora,
      cliente: alvo.cliente,
      descricao: `Abatimento parcial: ${alvo.descricao}`,
      valor: valorLancado,
      status: 'PAGO',
      data_pagamento: agora,
      forma_pagamento: formaPagamento,
      comanda_origem: alvo.id
    });
  }

  db.caixa.unshift({
    id: gerarId('CX'),
    empresa_id: empId,
    data_hora: agora,
    tipo: 'ENTRADA',
    valor: valorLancado,
    forma_pagamento: formaPagamento,
    descricao: `${ehQuitacao ? 'Recebimento Fiado' : 'Recebimento Parcial Fiado'}: ${alvo.cliente}`,
    operador: sessao.usuario.username,
    origem: 'Financeiro'
  });
  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    ehQuitacao ? 'FIADO_RECEBIDO' : 'FIADO_PARCIAL',
    `${alvo.cliente} (${formatarMoeda(valorLancado)})${ehQuitacao ? '' : ` | Restante: ${formatarMoeda(restante)}`}`
  );
  saveLocalDb(db);
  return {
    ok: true,
    msg: ehQuitacao
      ? `Recebimento de ${alvo.cliente} lançado no Caixa!`
      : `Abatimento de ${formatarMoeda(valorLancado)} lançado! Saldo restante: ${formatarMoeda(restante)}.`
  };
}

// ====================================================================
// 6. EQUIPE (RBAC: 1 ÚNICO ADMIN) & CONFIGURAÇÕES / REPLICAÇÃO
// ====================================================================


export async function converterFormaPagamentoCaixa(
  sessao: SessaoAtiva,
  movimento: MovimentoCaixa,
  novaForma: Exclude<FormaPagamento, 'Outro'>
): Promise<{ ok: boolean; msg: string }> {
  if (String(sessao.usuario.perfil || '').toUpperCase() !== 'DONO') {
    return { ok: false, msg: 'Acesso negado: apenas o Dono pode converter a forma de pagamento.' };
  }
  const empId = sessao.unidadeAtivaId;
  const agora = new Date().toISOString();
  const formaAntiga = movimento.forma_pagamento || 'Outro';

  const mCmd = String(movimento.descricao || '').match(/Comanda\s*#?(\d+)\s*\(([^)]+)\)/i);
  const numCmd = mCmd?.[1] || '';
  const cliNome = mCmd?.[2]?.trim() || 'Cliente';

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    if (novaForma === 'Fiado') {
      const idCr = await gerarProximoIdContasReceber(client, empId);
      const { error: errRec } = await client.from('contas_a_receber').insert({
        id: idCr,
        empresa_id: empId,
        data: agora,
        cliente: cliNome,
        descricao: numCmd ? `Comanda Fiado ${formatarCodigoPedidoPadrao('C', numCmd)}` : movimento.descricao,
        valor: movimento.valor,
        status: 'PENDENTE',
        forma_pagamento: 'Fiado',
        comanda_origem: numCmd ? formatarCodigoPedidoPadrao('C', numCmd) : movimento.id
      });
      if (errRec) return { ok: false, msg: errRec.message };

      await client.from('caixa').delete().eq('id', movimento.id).eq('empresa_id', empId);
    } else {
      const novaDesc = `${movimento.descricao} [Convertido de ${formaAntiga} → ${novaForma}]`;
      const { error } = await client
        .from('caixa')
        .update({ forma_pagamento: novaForma, descricao: novaDesc })
        .eq('id', movimento.id)
        .eq('empresa_id', empId);
      if (error) return { ok: false, msg: error.message };
    }

    if (numCmd) {
      await client
        .from('vendas')
        .update({ forma_pagamento: novaForma })
        .eq('empresa_id', empId)
        .eq('pedido_id', numCmd)
        .in('forma_pagamento', ['Outro', 'Outros', formaAntiga]);
    }

    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'CONVERSAO_FORMA_PGTO',
      detalhes: `${movimento.descricao} (${formatarMoeda(movimento.valor)}): ${formaAntiga} → ${novaForma}`,
      canal: 'WEB'
    });

    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      msg:
        novaForma === 'Fiado'
          ? `Lançamento convertido de "${formaAntiga}" para Fiado (movido para Contas a Receber)!`
          : `Forma de pagamento convertida de "${formaAntiga}" para "${novaForma}"!`
    };
  }

  const db = loadLocalDb();
  if (novaForma === 'Fiado') {
    db.caixa = db.caixa.filter((c) => c.id !== movimento.id);
    db.contasReceber.unshift({
      id: gerarId('CR'),
      empresa_id: empId,
      data: agora,
      cliente: cliNome,
      descricao: numCmd ? `Comanda Fiado ${formatarCodigoPedidoPadrao('C', numCmd)}` : movimento.descricao,
      valor: movimento.valor,
      status: 'PENDENTE',
      comanda_origem: numCmd || movimento.id
    });
  } else {
    const alvo = db.caixa.find((c) => c.id === movimento.id && c.empresa_id === empId);
    if (!alvo) return { ok: false, msg: 'Lançamento não encontrado.' };
    alvo.forma_pagamento = novaForma;
    alvo.descricao = `${alvo.descricao} [Convertido de ${formaAntiga} → ${novaForma}]`;
  }
  appendLocalLog(db, empId, sessao.usuario.username, 'CONVERSAO_FORMA_PGTO', `${formaAntiga} -> ${novaForma}`);
  saveLocalDb(db);
  return { ok: true, msg: `Forma de pagamento convertida para "${novaForma}"!` };
}

