import type {
  Cliente,
  Comanda,
  DeliveryPedido,
  Produto,
  SessaoAtiva
} from '../../types/domain';
import {
  getTenantSupabaseClient
} from './sharedRepoHelpers';

export async function obterComandasSnapshotParcial(sessao: SessaoAtiva): Promise<Comanda[] | null> {
  const client = getTenantSupabaseClient(sessao);
  if (!client) return null;
  const empId = sessao.unidadeAtivaId;
  const cutoff7dIso = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data: cmdRows, error } = await client
    .from('comandas')
    .select('id,empresa_id,pedido,cliente,mesa,status,data_abertura,data_fechamento,total,pago,saldo,operador')
    .eq('empresa_id', empId)
    .or(`status.eq.ABERTA,data_abertura.gte.${cutoff7dIso}`)
    .order('data_abertura', { ascending: false });
  if (error || !cmdRows) return null;

  const ids = (cmdRows as Array<{ id: string }>).map((c) => c.id);
  const { data: itensRows } = ids.length
    ? await client
        .from('comanda_itens')
        .select('id,comanda_id,produto_id,produto_nome,quantidade,preco_unitario,subtotal,hora')
        .eq('empresa_id', empId)
        .in('comanda_id', ids)
    : { data: [] };
  const itensArr = (itensRows || []) as Array<Record<string, unknown>>;
  return (cmdRows as Comanda[]).map((c) => ({
    ...c,
    itens: itensArr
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
}


export async function obterDeliverySnapshotParcial(sessao: SessaoAtiva): Promise<DeliveryPedido[] | null> {
  const client = getTenantSupabaseClient(sessao);
  if (!client) return null;
  const empId = sessao.unidadeAtivaId;
  const cutoff7dIso = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data: delRows, error } = await client
    .from('delivery')
    .select('id,empresa_id,pedido,cliente,telefone,endereco,status,valor_produtos,taxa_entrega,total,forma_pagamento,entregador,observacoes,data_hora')
    .eq('empresa_id', empId)
    .or(`status.in.(PENDENTE,PREPARANDO,EM_ROTA),data_hora.gte.${cutoff7dIso}`)
    .order('data_hora', { ascending: false });
  if (error || !delRows) return null;

  const ids = (delRows as Array<{ id: string }>).map((d) => d.id);
  const { data: itensRows } = ids.length
    ? await client
        .from('delivery_itens')
        .select('id,delivery_id,pedido,produto_nome,quantidade,preco_unitario,subtotal,hora')
        .eq('empresa_id', empId)
        .in('delivery_id', ids)
    : { data: [] };
  const itensArr = (itensRows || []) as Array<Record<string, unknown>>;
  return (delRows as DeliveryPedido[]).map((d) => ({
    ...d,
    itens: itensArr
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
}


export async function obterProdutosSnapshotParcial(sessao: SessaoAtiva): Promise<Produto[] | null> {
  const client = getTenantSupabaseClient(sessao);
  if (!client) return null;
  const empId = sessao.unidadeAtivaId;
  const empUpper = empId.toUpperCase();
  const [prodRes, cfgRes] = await Promise.all([
    client
      .from('produtos')
      .select('id,empresa_id,nome,categoria,marca,volume,preco_venda,estoque_minimo,custo_medio,margem_pct,preco_sugerido,estoque_atual,ativo')
      .eq('empresa_id', empId)
      .order('nome'),
    client
      .from('config')
      .select('chave,valor')
      .in('chave', [`PRODUTOS_VALIDADE_${empUpper}`, `PRODUTOS_DISPONIBILIDADE_${empUpper}`])
  ]);
  if (prodRes.error || !prodRes.data) return null;

  let validadesMap: Record<string, string> = {};
  let dispMap: Record<string, Produto['disponibilidade']> = {};
  for (const row of (cfgRes.data || []) as Array<{ chave?: string; valor?: string }>) {
    const k = String(row.chave || '').toUpperCase();
    try {
      if (k === `PRODUTOS_VALIDADE_${empUpper}` && row.valor) {
        validadesMap = JSON.parse(row.valor) as Record<string, string>;
      } else if (k === `PRODUTOS_DISPONIBILIDADE_${empUpper}` && row.valor) {
        dispMap = JSON.parse(row.valor) as Record<string, Produto['disponibilidade']>;
      }
    } catch (err) {
      console.warn('[snapshotParcialRepo] Falha ao ler config auxiliar de produtos:', err);
    }
  }

  return (prodRes.data as Produto[]).map((p) => ({
    ...p,
    data_validade: validadesMap[p.id] || p.data_validade || '',
    disponibilidade: dispMap[p.id] || p.disponibilidade
  }));
}


export async function obterClientesSnapshotParcial(sessao: SessaoAtiva): Promise<Cliente[] | null> {
  const client = getTenantSupabaseClient(sessao);
  if (!client) return null;
  const empId = sessao.unidadeAtivaId;
  const { data, error } = await client
    .from('clientes')
    .select('id,empresa_id,nome,telefone,endereco,limite_fiado,saldo_devedor,status,observacao')
    .eq('empresa_id', empId)
    .order('nome');
  if (error || !data) return null;
  return data as Cliente[];
}


export async function obterHistoricoComandasDeliveryPeriodo(
  sessao: SessaoAtiva,
  dataInicioYmd: string,
  dataFimYmd: string
): Promise<{ comandas: Comanda[]; delivery: DeliveryPedido[] } | null> {
  const client = getTenantSupabaseClient(sessao);
  if (!client) return null;
  const empId = sessao.unidadeAtivaId;
  const iniIso = `${dataInicioYmd}T00:00:00.000Z`;
  const fimIso = `${dataFimYmd}T23:59:59.999Z`;

  const [cmdRes, delRes] = await Promise.all([
    client
      .from('comandas')
      .select('id,empresa_id,pedido,cliente,mesa,status,data_abertura,data_fechamento,total,pago,saldo,operador')
      .eq('empresa_id', empId)
      .gte('data_abertura', iniIso)
      .lte('data_abertura', fimIso)
      .order('data_abertura', { ascending: false }),
    client
      .from('delivery')
      .select('id,empresa_id,pedido,cliente,telefone,endereco,status,valor_produtos,taxa_entrega,total,forma_pagamento,entregador,observacoes,data_hora')
      .eq('empresa_id', empId)
      .gte('data_hora', iniIso)
      .lte('data_hora', fimIso)
      .order('data_hora', { ascending: false })
  ]);

  const cmdRows = (cmdRes.data || []) as Comanda[];
  const delRows = (delRes.data || []) as DeliveryPedido[];
  const cmdIds = cmdRows.map((c) => c.id);
  const delIds = delRows.map((d) => d.id);

  const [cmdItensRes, delItensRes] = await Promise.all([
    cmdIds.length
      ? client
          .from('comanda_itens')
          .select('id,comanda_id,produto_id,produto_nome,quantidade,preco_unitario,subtotal,hora')
          .eq('empresa_id', empId)
          .in('comanda_id', cmdIds)
      : Promise.resolve({ data: [] }),
    delIds.length
      ? client
          .from('delivery_itens')
          .select('id,delivery_id,pedido,produto_nome,quantidade,preco_unitario,subtotal,hora')
          .eq('empresa_id', empId)
          .in('delivery_id', delIds)
      : Promise.resolve({ data: [] })
  ]);

  const cmdItensArr = (cmdItensRes.data || []) as Array<Record<string, unknown>>;
  const delItensArr = (delItensRes.data || []) as Array<Record<string, unknown>>;

  return {
    comandas: cmdRows.map((c) => ({
      ...c,
      itens: cmdItensArr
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
    })),
    delivery: delRows.map((d) => ({
      ...d,
      itens: delItensArr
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
    }))
  };
}

