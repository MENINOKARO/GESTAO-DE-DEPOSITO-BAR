import type {
  Compra,
  DisponibilidadeProduto,
  Produto,
  SessaoAtiva
} from '../../types/domain';
import { normalizarDisponibilidadeProduto } from '../../utils/produtoDisponibilidade';
import {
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
  obterWebappUrlSyncEmpresa,
  notificarItemPlanilhaPosMutacao,
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  lerChaveConfigSaas,
  gravarChaveConfigSaas,
  gerarProximoIdProduto,
  gerarProximoIdCompra
} from './sharedRepoHelpers';

export async function salvarProduto(
  sessao: SessaoAtiva,
  dados: Partial<Produto> & { nome: string; preco_venda: number }
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const clientProd = getTenantSupabaseClient(sessao);
  const custo = Number(dados.custo_medio) || 0;
  const venda = Number(dados.preco_venda) || 0;
  const margem = custo > 0 ? Number((((venda - custo) / custo) * 100).toFixed(2)) : 0;
  const idFinal = dados.id && dados.id.trim() ? dados.id.trim() : await gerarProximoIdProduto(clientProd, empId);

  const registro: Produto = {
    id: idFinal,
    empresa_id: empId,
    nome: formatarPadraoEscrita(dados.nome),
    categoria: formatarPadraoEscrita(dados.categoria || 'Geral') || 'Geral',
    marca: formatarPadraoEscrita(dados.marca || ''),
    volume: (dados.volume || '').trim(),
    preco_venda: venda,
    estoque_minimo: Number(dados.estoque_minimo) || 0,
    custo_medio: custo,
    margem_pct: margem,
    preco_sugerido: venda,
    estoque_atual: Number(dados.estoque_atual) || 0,
    ativo: dados.ativo !== undefined ? Boolean(dados.ativo) : true
  };

  const dataValidade = String(dados.data_validade || '').trim();
  const dispNormalizada = dados.disponibilidade
    ? normalizarDisponibilidadeProduto(dados.disponibilidade)
    : undefined;
  if (clientProd) {
    const { error } = await clientProd.from('produtos').upsert(registro, { onConflict: 'id' });
    if (error) return { ok: false, msg: error.message };
    try {
      const keyVal = `PRODUTOS_VALIDADE_${empId.toUpperCase()}`;
      const localKeyVal = `gn360_validades_${empId}`;
      const mapaVal = await lerChaveConfigSaas<Record<string, string>>(clientProd, keyVal, localKeyVal, {});
      if (dataValidade) {
        mapaVal[registro.id] = dataValidade;
      } else {
        delete mapaVal[registro.id];
      }
      await gravarChaveConfigSaas(clientProd, keyVal, localKeyVal, mapaVal);
    } catch (err) {
      registrarErroOperacional('dataRepository.salvarProduto', err, undefined, 'aviso');
      // non-blocking
    }
    if (dispNormalizada !== undefined) {
      try {
        const keyDisp = `PRODUTOS_DISPONIBILIDADE_${empId.toUpperCase()}`;
        const localKeyDisp = `gn360_produtos_disp_${empId}`;
        const mapaDisp = await lerChaveConfigSaas<Record<string, DisponibilidadeProduto>>(
          clientProd,
          keyDisp,
          localKeyDisp,
          {}
        );
        if (dispNormalizada.modo !== 'SEMPRE') {
          mapaDisp[registro.id] = dispNormalizada;
        } else {
          delete mapaDisp[registro.id];
        }
        await gravarChaveConfigSaas(clientProd, keyDisp, localKeyDisp, mapaDisp);
      } catch (err) {
        registrarErroOperacional('dataRepository.salvarProduto.disponibilidade', err, { empresaId: empId }, 'aviso');
      }
    }
    await clientProd.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: dados.id ? 'PRODUTO_EDITADO' : 'PRODUTO_CADASTRADO',
      detalhes: `${registro.nome} (Preço: ${formatarMoeda(registro.preco_venda)}, Estoque: ${registro.estoque_atual})`,
      canal: 'WEB'
    });
    notificarItemPlanilhaPosMutacao(sessao, {
      entidade: 'produto',
      operacao: 'upsert',
      itemId: registro.id,
      dados: { ...registro, data_validade: dataValidade }
    });
    return { ok: true, msg: `Produto "${registro.nome}" salvo com sucesso!` };
  }

  const registroCompleto: Produto = {
    ...registro,
    data_validade: dataValidade,
    disponibilidade: dispNormalizada && dispNormalizada.modo !== 'SEMPRE' ? dispNormalizada : undefined
  };
  const db = loadLocalDb();
  const idx = db.produtos.findIndex((p) => p.id === registro.id && p.empresa_id === empId);
  if (idx >= 0) {
    db.produtos[idx] = registroCompleto;
  } else {
    db.produtos.unshift(registroCompleto);
  }
  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    idx >= 0 ? 'PRODUTO_EDITADO' : 'PRODUTO_CADASTRADO',
    `${registro.nome} (${formatarMoeda(registro.preco_venda)})`
  );
  saveLocalDb(db);
  return { ok: true, msg: `Produto "${registro.nome}" salvo com sucesso!` };
}

export async function alternarAtivoProduto(
  sessao: SessaoAtiva,
  produtoId: string,
  ativo: boolean
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('produtos')
      .update({ ativo, updated_at: new Date().toISOString() })
      .eq('id', produtoId)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };
    notificarItemPlanilhaPosMutacao(sessao, {
      entidade: 'produto_saldo',
      operacao: 'upsert',
      itemId: produtoId,
      dados: { id: produtoId, ativo }
    });
    return { ok: true, msg: ativo ? 'Produto reativado para venda!' : 'Produto pausado no cardápio.' };
  }

  const db = loadLocalDb();
  const prod = db.produtos.find((p) => p.id === produtoId && p.empresa_id === empId);
  if (!prod) return { ok: false, msg: 'Produto não encontrado.' };
  prod.ativo = ativo;
  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    ativo ? 'PRODUTO_REATIVADO' : 'PRODUTO_PAUSADO',
    prod.nome
  );
  saveLocalDb(db);
  return {
    ok: true,
    msg: ativo ? `"${prod.nome}" reativado para venda!` : `"${prod.nome}" pausado no cardápio.`
  };
}


export async function ajustarQuantidadeEstoque(
  sessao: SessaoAtiva,
  produtoId: string,
  novaQuantidade: number
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  const qtd = Math.max(0, Number(novaQuantidade) || 0);

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('produtos')
      .update({ estoque_atual: qtd, updated_at: new Date().toISOString() })
      .eq('id', produtoId)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };
    notificarItemPlanilhaPosMutacao(sessao, {
      entidade: 'produto_saldo',
      operacao: 'upsert',
      itemId: produtoId,
      dados: { id: produtoId, estoque_atual: qtd }
    });
    return { ok: true, msg: 'Estoque atualizado!' };
  }

  const db = loadLocalDb();
  const prod = db.produtos.find((p) => p.id === produtoId && p.empresa_id === empId);
  if (!prod) return { ok: false, msg: 'Produto não encontrado.' };
  const anterior = prod.estoque_atual;
  prod.estoque_atual = qtd;
  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    'AJUSTE_ESTOQUE',
    `${prod.nome}: ${anterior} -> ${qtd}`
  );
  saveLocalDb(db);
  return { ok: true, msg: `Estoque de "${prod.nome}" ajustado para ${qtd}.` };
}

// ====================================================================
// 5. FINANCEIRO (CONTAS A PAGAR & RECEBER / FIADOS)
// ====================================================================


export function extrairResumoCompra(c: Compra): {
  idCompra: string;
  forma: string;
  nfUrl: string;
  temNf: boolean;
} {
  const rawNf = String(c.nota_fiscal || '').trim();
  const parts = rawNf.split('|');
  const rawId = String(c.id || '').trim();
  let idCompra = rawId;
  if (parts[0] && /^(CPR|CMP)/i.test(parts[0].trim())) {
    idCompra = parts[0].trim();
  } else if (/^(CPR\d+)-\d+$/i.test(rawId)) {
    idCompra = rawId.replace(/-\d+$/, '');
  } else if (!/^CMP-(SH|SHEET)-/i.test(rawId) && /^CMP-[^-]+-\d{1,3}$/i.test(rawId)) {
    idCompra = rawId.replace(/-\d{1,3}$/, '');
  }

  let forma = (parts[1] || '').trim();
  if (!forma) {
    if (parts.length === 1 && rawNf && !/^(CPR|CMP)/i.test(rawNf) && !rawNf.startsWith('http')) {
      forma = rawNf;
    } else {
      forma = 'Dinheiro';
    }
  }
  const nfUrl =
    parts[2] && parts[2].startsWith('http')
      ? parts[2]
      : rawNf.startsWith('http')
      ? rawNf
      : '';
  return { idCompra, forma, nfUrl, temNf: Boolean(nfUrl) };
}


export function listarComprasSemNf(compras: Compra[] = []): Array<{
  idCompra: string;
  fornecedor: string;
  valorTotal: number;
  data_hora: string;
}> {
  const mapa = new Map<string, { idCompra: string; fornecedor: string; valorTotal: number; data_hora: string; temNf: boolean }>();
  for (const c of compras) {
    const { idCompra, temNf } = extrairResumoCompra(c);
    const grupoKey = `${idCompra}|${String(c.data_hora || '').slice(0, 10)}|${String(c.fornecedor || '').trim().toLowerCase()}`;
    const atual = mapa.get(grupoKey);
    if (!atual) {
      mapa.set(grupoKey, {
        idCompra,
        fornecedor: c.fornecedor || 'Fornecedor',
        valorTotal: Number(c.valor_total) || 0,
        data_hora: c.data_hora,
        temNf
      });
    } else {
      atual.valorTotal = Number((atual.valorTotal + (Number(c.valor_total) || 0)).toFixed(2));
      if (temNf) atual.temNf = true;
    }
  }
  return Array.from(mapa.values())
    .filter((x) => !x.temNf)
    .map(({ idCompra, fornecedor, valorTotal, data_hora }) => ({ idCompra, fornecedor, valorTotal, data_hora }));
}


export async function analisarNotaFiscalViaAppsScript(
  sessao: SessaoAtiva,
  base64: string,
  mimeType: string,
  fileName: string
): Promise<{
  ok: boolean;
  msg?: string;
  fornecedor?: string;
  numero_nf?: string;
  chave_acesso?: string;
  data_emissao?: string;
  forma_pagamento?: string;
  valor_total?: number;
  observacao?: string;
  itens?: Array<{ produto_lido: string; produto_sugerido: string; qtd: number; unit: number; total: number }>;
}> {
  const webAppUrl = obterWebappUrlSyncEmpresa(sessao);
  if (!webAppUrl) {
    return { ok: false, msg: 'URL do WebApp Apps Script não configurada em Config.' };
  }
  try {
    const res = await fetch(webAppUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'ANALISAR_NF',
        empresa_id: sessao.unidadeAtivaId,
        base64,
        mimeType,
        fileName
      })
    });
    const json = (await res.json()) as Record<string, unknown>;
    return json as {
      ok: boolean;
      msg?: string;
      fornecedor?: string;
      numero_nf?: string;
      chave_acesso?: string;
      data_emissao?: string;
      forma_pagamento?: string;
      valor_total?: number;
      observacao?: string;
      itens?: Array<{ produto_lido: string; produto_sugerido: string; qtd: number; unit: number; total: number }>;
    };
  } catch (err) {
    return { ok: false, msg: `Falha ao ler nota fiscal: ${err instanceof Error ? err.message : String(err)}` };
  }
}


export async function uploadNotaFiscalCompra(
  sessao: SessaoAtiva,
  idCompra: string,
  base64: string,
  mimeType: string,
  fileName: string
): Promise<{ ok: boolean; msg: string; fileUrl?: string }> {
  const webAppUrl = obterWebappUrlSyncEmpresa(sessao);
  if (!webAppUrl) {
    return { ok: false, msg: 'URL do WebApp Apps Script não configurada.' };
  }
  try {
    const res = await fetch(webAppUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'UPLOAD_NF_DRIVE',
        empresa_id: sessao.unidadeAtivaId,
        idCompra,
        base64,
        mimeType,
        fileName
      })
    });
    const json = (await res.json()) as { ok: boolean; msg?: string; fileUrl?: string };
    if (json.ok && json.fileUrl) {
      const client = getTenantSupabaseClient(sessao);
      if (client) {
        const { data: rows } = await client
          .from('compras')
          .select('id,nota_fiscal')
          .eq('empresa_id', sessao.unidadeAtivaId)
          .ilike('nota_fiscal', `${idCompra}%`);
        for (const r of (rows || []) as Array<{ id: string; nota_fiscal?: string }>) {
          const parts = String(r.nota_fiscal || idCompra).split('|');
          const forma = parts[1] || 'Dinheiro';
          await client
            .from('compras')
            .update({ nota_fiscal: `${idCompra}|${forma}|${json.fileUrl}` })
            .eq('id', r.id);
        }
      }
      notificarPlanilhaPosMutacao(sessao);
    }
    return { ok: Boolean(json.ok), msg: json.msg || 'Upload concluído!', fileUrl: json.fileUrl };
  } catch (err) {
    return { ok: false, msg: `Erro no upload da NF: ${err instanceof Error ? err.message : String(err)}` };
  }
}


export async function registrarCompraEstoque(
  sessao: SessaoAtiva,
  dados: {
    fornecedor: string;
    formaPagamento: string;
    vencimento?: string;
    observacao?: string;
    itens: Array<{ produto: Produto; quantidade: number; custoUnitario: number }>;
    nfArquivo?: { base64: string; mimeType: string; fileName: string } | null;
    comprasSemNfAtuais?: number;
  }
): Promise<{ ok: boolean; msg: string; idCompra?: string; semNf?: boolean; fileUrl?: string }> {
  const empId = sessao.unidadeAtivaId;
  const fornecedor = dados.fornecedor.trim() || 'Fornecedor';
  const forma = dados.formaPagamento.trim() || 'Dinheiro';
  if (!dados.itens || dados.itens.length === 0) {
    return { ok: false, msg: 'Adicione ao menos 1 produto ao carrinho de compras.' };
  }

  const agora = new Date().toISOString();
  const isPrazo = /BOLETO|CONSIGNADO|PRAZO/i.test(forma);
  let totalGeral = 0;
  for (const it of dados.itens) {
    if ((Number(it.quantidade) || 0) <= 0 || (Number(it.custoUnitario) || 0) < 0) {
      return { ok: false, msg: `Quantidade ou custo inválido para "${it.produto.nome}".` };
    }
    totalGeral += Number((Number(it.quantidade) * Number(it.custoUnitario)).toFixed(2));
  }
  totalGeral = Number(totalGeral.toFixed(2));

  const client = getTenantSupabaseClient(sessao);
  const idCompra = await gerarProximoIdCompra(client, empId);

  if (client) {
    const rowsCompras = dados.itens.map((it, idx) => {
      const qtd = Number(it.quantidade) || 0;
      const custoUnit = Number(it.custoUnitario) || 0;
      const valTot = Number((qtd * custoUnit).toFixed(2));
      return {
        id: `${idCompra}-${idx + 1}`,
        empresa_id: empId,
        data_hora: agora,
        fornecedor,
        produto_nome: it.produto.nome,
        quantidade: qtd,
        custo_unitario: custoUnit,
        valor_total: valTot,
        nota_fiscal: `${idCompra}|${forma}`,
        operador: sessao.usuario.username
      };
    });

    const { error: errCmp } = await client.from('compras').insert(rowsCompras);
    if (errCmp) return { ok: false, msg: errCmp.message };

    for (const it of dados.itens) {
      const qtd = Number(it.quantidade) || 0;
      const custoUnit = Number(it.custoUnitario) || 0;
      const { data: prodDb } = await client
        .from('produtos')
        .select('estoque_atual,custo_medio,preco_venda')
        .eq('id', it.produto.id)
        .eq('empresa_id', empId)
        .single();
      const estAnt = prodDb ? Number((prodDb as { estoque_atual: number }).estoque_atual) || 0 : Number(it.produto.estoque_atual) || 0;
      const custoAnt = prodDb ? Number((prodDb as { custo_medio: number }).custo_medio) || 0 : Number(it.produto.custo_medio) || 0;
      const vendaAtual = prodDb ? Number((prodDb as { preco_venda: number }).preco_venda) || 0 : Number(it.produto.preco_venda) || 0;

      const novoEst = Number((estAnt + qtd).toFixed(2));
      const novoCustoMedio =
        estAnt > 0 && custoAnt > 0
          ? Number((((estAnt * custoAnt) + (qtd * custoUnit)) / (estAnt + qtd)).toFixed(2))
          : Number(custoUnit.toFixed(2));
      const novaMargem =
        novoCustoMedio > 0
          ? Number((((vendaAtual - novoCustoMedio) / novoCustoMedio) * 100).toFixed(2))
          : 0;

      await client
        .from('produtos')
        .update({
          estoque_atual: novoEst,
          custo_medio: novoCustoMedio,
          margem_pct: novaMargem,
          updated_at: agora
        })
        .eq('id', it.produto.id)
        .eq('empresa_id', empId);
    }

    if (isPrazo) {
      await client.from('contas_a_pagar').upsert(
        {
          id: idCompra,
          empresa_id: empId,
          descricao: fornecedor,
          fornecedor,
          categoria: 'Fornecedores',
          valor: totalGeral,
          vencimento: dados.vencimento || agora.slice(0, 10),
          status: 'PENDENTE',
          forma_pagamento: forma
        },
        { onConflict: 'id' }
      );
    } else if (totalGeral > 0) {
      await client.from('caixa').insert({
        id: gerarId('CX'),
        empresa_id: empId,
        data_hora: agora,
        tipo: 'SAIDA',
        valor: totalGeral,
        forma_pagamento: forma,
        descricao: `COMPRA ${idCompra} (${fornecedor})${dados.observacao ? ' - ' + dados.observacao.trim() : ''}`,
        operador: sessao.usuario.username,
        origem: 'COMPRA'
      });
    }

    let fileUrl: string | undefined;
    let semNf = true;
    if (dados.nfArquivo && dados.nfArquivo.base64) {
      const up = await uploadNotaFiscalCompra(
        sessao,
        idCompra,
        dados.nfArquivo.base64,
        dados.nfArquivo.mimeType,
        dados.nfArquivo.fileName
      );
      if (up.ok && up.fileUrl) {
        fileUrl = up.fileUrl;
        semNf = false;
      }
    }

    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'COMPRA_REGISTRADA',
      detalhes: `${idCompra} | ${fornecedor} | ${dados.itens.length} item(ns) | ${formatarMoeda(totalGeral)} (${forma})${semNf ? ' | SEM ANEXO NF' : ' | NF ANEXADA'}`,
      canal: 'WEB'
    });

    const totalSemNfAgora = (dados.comprasSemNfAtuais || 0) + (semNf ? 1 : 0);
    if (semNf && String(sessao.usuario.perfil || '').toUpperCase() === 'GERENTE') {
      const empAlvo = sessao.empresa;
      if (empAlvo.telegram_bot_token && empAlvo.telegram_chat_id) {
        void enviarMensagemTelegram(
          empAlvo,
          `⚠️ <b>Alerta de Compra Sem Nota Fiscal — ${empAlvo.nome}</b>\n` +
            `Gerente: <b>${sessao.usuario.nome}</b>\n` +
            `Compra: <b>${idCompra}</b> (${fornecedor})\n` +
            `Valor: <b>${formatarMoeda(totalGeral)}</b> (${forma})\n` +
            `📌 <i>Compra registrada sem anexo de Nota Fiscal. Total pendente de anexo: <b>${totalSemNfAgora}</b> compra(s).</i>`
        );
      }
    }

    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      idCompra,
      semNf,
      fileUrl,
      msg: isPrazo
        ? `Compra ${idCompra} (${formatarMoeda(totalGeral)}) lançada! Estoque atualizado e conta a pagar ${idCompra} gerada.`
        : `Compra ${idCompra} (${formatarMoeda(totalGeral)}) lançada! Estoque e saída no Caixa atualizados.`
    };
  }

  const db = loadLocalDb();
  for (const it of dados.itens) {
    const prod = db.produtos.find((p) => p.id === it.produto.id && p.empresa_id === empId);
    if (prod) {
      const estAnt = Number(prod.estoque_atual) || 0;
      const custoAnt = Number(prod.custo_medio) || 0;
      prod.estoque_atual = Number((estAnt + it.quantidade).toFixed(2));
      prod.custo_medio =
        estAnt > 0 && custoAnt > 0
          ? Number((((estAnt * custoAnt) + (it.quantidade * it.custoUnitario)) / (estAnt + it.quantidade)).toFixed(2))
          : Number(it.custoUnitario.toFixed(2));
      prod.margem_pct =
        prod.custo_medio > 0
          ? Number((((prod.preco_venda - prod.custo_medio) / prod.custo_medio) * 100).toFixed(2))
          : 0;
    }
  }
  if (isPrazo) {
    db.contasPagar.unshift({
      id: idCompra,
      empresa_id: empId,
      descricao: fornecedor,
      fornecedor,
      categoria: 'Fornecedores',
      valor: totalGeral,
      vencimento: dados.vencimento || agora.slice(0, 10),
      status: 'PENDENTE',
      forma_pagamento: forma
    });
  } else if (totalGeral > 0) {
    db.caixa.unshift({
      id: gerarId('CX'),
      empresa_id: empId,
      data_hora: agora,
      tipo: 'SAIDA',
      valor: totalGeral,
      forma_pagamento: forma,
      descricao: `COMPRA ${idCompra} (${fornecedor})`,
      operador: sessao.usuario.username,
      origem: 'COMPRA'
    });
  }
  appendLocalLog(db, empId, sessao.usuario.username, 'COMPRA_REGISTRADA', `${idCompra} — ${formatarMoeda(totalGeral)}`);
  saveLocalDb(db);
  return { ok: true, idCompra, msg: `Compra ${idCompra} registrada com sucesso!` };
}


export async function obterTextoPendenciaNfTelegram(
  client: ReturnType<typeof getTenantSupabaseClient>,
  empId: string
): Promise<string> {
  if (!client) return '';
  try {
    const { data } = await client
      .from('compras')
      .select('id,fornecedor,valor_total,nota_fiscal,data_hora')
      .eq('empresa_id', empId)
      .order('data_hora', { ascending: false })
      .limit(100);
    const pendentes = listarComprasSemNf((data || []) as Compra[]);
    if (pendentes.length === 0) return '';
    const amostra = pendentes
      .slice(0, 4)
      .map((p) => `• ${p.idCompra} (${p.fornecedor} — ${formatarMoeda(p.valorTotal)})`)
      .join('\n');
    return `\n\n📄 <b>Compras sem Nota Fiscal anexada (${pendentes.length}):</b>\n${amostra}${pendentes.length > 4 ? `\n<i>...e mais ${pendentes.length - 4} compra(s).</i>` : ''}`;
  } catch (err) {
    registrarErroOperacional('dataRepository.obterTextoPendenciaNfTelegram', err, undefined, 'aviso');
    return '';
  }
}


export async function recalcularValoresEstoque(
  sessao: SessaoAtiva,
  produtos: Produto[]
): Promise<{ ok: boolean; msg: string }> {
  const empId = sessao.unidadeAtivaId;
  let atualizados = 0;
  let totalCusto = 0;
  let totalVenda = 0;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    for (const p of produtos) {
      const custo = Number(p.custo_medio) || 0;
      const venda = Number(p.preco_venda) || 0;
      const qtd = Number(p.estoque_atual) || 0;
      totalCusto += custo * qtd;
      totalVenda += venda * qtd;
      const margemCalculada = custo > 0 ? Number((((venda - custo) / custo) * 100).toFixed(2)) : 0;
      if (Math.abs((Number(p.margem_pct) || 0) - margemCalculada) > 0.01) {
        await client
          .from('produtos')
          .update({ margem_pct: margemCalculada, preco_sugerido: venda, updated_at: new Date().toISOString() })
          .eq('id', p.id)
          .eq('empresa_id', empId);
        atualizados += 1;
      }
    }
    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'RECALCULO_ESTOQUE',
      detalhes: `${produtos.length} produto(s) | ${atualizados} margem(ns) corrigida(s) | Custo: ${formatarMoeda(totalCusto)} | Venda: ${formatarMoeda(totalVenda)}`,
      canal: 'WEB'
    });
    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      msg: `Estoque recalculado! ${atualizados} produto(s) atualizado(s). Valor Venda: ${formatarMoeda(totalVenda)}.`
    };
  }

  const db = loadLocalDb();
  for (const p of db.produtos) {
    if (p.empresa_id !== empId) continue;
    const custo = Number(p.custo_medio) || 0;
    const venda = Number(p.preco_venda) || 0;
    const qtd = Number(p.estoque_atual) || 0;
    totalCusto += custo * qtd;
    totalVenda += venda * qtd;
    const margemCalculada = custo > 0 ? Number((((venda - custo) / custo) * 100).toFixed(2)) : 0;
    if (Math.abs((Number(p.margem_pct) || 0) - margemCalculada) > 0.01) {
      p.margem_pct = margemCalculada;
      p.preco_sugerido = venda;
      atualizados += 1;
    }
  }
  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    'RECALCULO_ESTOQUE',
    `${atualizados} atualizado(s) | Custo: ${formatarMoeda(totalCusto)} | Venda: ${formatarMoeda(totalVenda)}`
  );
  saveLocalDb(db);
  return {
    ok: true,
    msg: `Recálculo concluído: ${atualizados} produto(s) atualizado(s). Patrimônio em venda: ${formatarMoeda(totalVenda)}.`
  };
}

export interface AvaliacaoExclusaoProduto {
  permitido: boolean;
  zerado: boolean;
  vencido: boolean;
  estoqueAtual: number;
  motivo: 'ZERADO' | 'VENCIDO' | 'POSSUI_ESTOQUE';
}

export function avaliarExclusaoProduto(
  produto: Pick<Produto, 'estoque_atual' | 'data_validade'>
): AvaliacaoExclusaoProduto {
  const estoqueAtual = Number(produto.estoque_atual) || 0;
  const zerado = estoqueAtual <= 0;
  let vencido = false;
  if (produto.data_validade) {
    const ms = new Date(`${produto.data_validade}T12:00:00`).getTime();
    if (!Number.isNaN(ms)) {
      vencido = Math.ceil((ms - Date.now()) / 86400000) <= 0;
    }
  }
  const permitido = zerado || vencido;
  const motivo: AvaliacaoExclusaoProduto['motivo'] = zerado
    ? 'ZERADO'
    : vencido
    ? 'VENCIDO'
    : 'POSSUI_ESTOQUE';
  return { permitido, zerado, vencido, estoqueAtual, motivo };
}

export async function excluirProduto(
  sessao: SessaoAtiva,
  produto: Produto
): Promise<{ ok: boolean; msg: string }> {
  if (sessao.usuario.perfil !== 'DONO') {
    return { ok: false, msg: 'Apenas o perfil Dono pode excluir produtos.' };
  }

  const avaliacao = avaliarExclusaoProduto(produto);
  if (!avaliacao.permitido) {
    return {
      ok: false,
      msg: `Este produto ainda possui ${avaliacao.estoqueAtual} unidade(s) em estoque e não está vencido.`
    };
  }

  const empId = sessao.unidadeAtivaId;
  const motivoTexto = avaliacao.zerado ? 'estoque zerado' : 'produto vencido';
  const client = getTenantSupabaseClient(sessao);

  if (client) {
    const { error } = await client
      .from('produtos')
      .delete()
      .eq('id', produto.id)
      .eq('empresa_id', empId);
    if (error) return { ok: false, msg: error.message };

    try {
      const keyVal = `PRODUTOS_VALIDADE_${empId.toUpperCase()}`;
      const localKeyVal = `gn360_validades_${empId}`;
      const mapaVal = await lerChaveConfigSaas<Record<string, string>>(client, keyVal, localKeyVal, {});
      if (produto.id in mapaVal) {
        delete mapaVal[produto.id];
        await gravarChaveConfigSaas(client, keyVal, localKeyVal, mapaVal);
      }
    } catch (err) {
      registrarErroOperacional('dataRepository.excluirProduto.validade', err, { empresaId: empId }, 'aviso');
    }

    try {
      const keyDisp = `PRODUTOS_DISPONIBILIDADE_${empId.toUpperCase()}`;
      const localKeyDisp = `gn360_produtos_disp_${empId}`;
      const mapaDisp = await lerChaveConfigSaas<Record<string, DisponibilidadeProduto>>(
        client,
        keyDisp,
        localKeyDisp,
        {}
      );
      if (produto.id in mapaDisp) {
        delete mapaDisp[produto.id];
        await gravarChaveConfigSaas(client, keyDisp, localKeyDisp, mapaDisp);
      }
    } catch (err) {
      registrarErroOperacional('dataRepository.excluirProduto.disponibilidade', err, { empresaId: empId }, 'aviso');
    }

    await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      usuario: sessao.usuario.username,
      acao: 'EXCLUSAO_PRODUTO',
      detalhes: `${produto.nome} (${produto.id}) | Saldo: ${avaliacao.estoqueAtual} un | Motivo: ${motivoTexto}`,
      canal: 'WEB'
    });
    notificarItemPlanilhaPosMutacao(sessao, {
      entidade: 'produto',
      operacao: 'delete',
      itemId: produto.id,
      dados: { id: produto.id, nome: produto.nome }
    });
    return { ok: true, msg: `Produto "${produto.nome}" excluído com sucesso (${motivoTexto}).` };
  }

  const db = loadLocalDb();
  db.produtos = db.produtos.filter((p) => !(p.id === produto.id && p.empresa_id === empId));
  appendLocalLog(
    db,
    empId,
    sessao.usuario.username,
    'EXCLUSAO_PRODUTO',
    `${produto.nome} (${produto.id}) | Saldo: ${avaliacao.estoqueAtual} un | Motivo: ${motivoTexto}`
  );
  saveLocalDb(db);
  return { ok: true, msg: `Produto "${produto.nome}" excluído com sucesso (${motivoTexto}).` };
}

