import type {
  DeliveryPedido,
  Empresa,
  Motoboy,
  SessaoAtiva
} from '../../types/domain';
import {
  formatarMoeda,
  formatarTextoInicialMaiuscula
} from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';
import {
  notificarPlanilhaPosMutacao,
  getTenantSupabaseClient,
  lerChaveConfigSaas,
  gravarChaveConfigSaas,
  normalizarTelefoneDigitos,
  enviarMensagemCanalPedido
} from './sharedRepoHelpers';
import {
  atualizarStatusDelivery
} from './deliveryRepo';

export async function listarMotoboysEmpresa(sessao: SessaoAtiva): Promise<Motoboy[]> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  const key = `MOTOBOYS_${empId.toUpperCase()}`;
  const localKey = `gn360_motoboys_${empId}`;
  const lista = await lerChaveConfigSaas<Motoboy[]>(client, key, localKey, []);
  return Array.isArray(lista) ? lista : [];
}


export async function salvarMotoboyEmpresa(
  sessao: SessaoAtiva,
  dados: Omit<Motoboy, 'id' | 'empresa_id'> & { id?: string }
): Promise<{ ok: boolean; msg: string; motoboys: Motoboy[] }> {
  const empId = sessao.unidadeAtivaId;
  const atual = await listarMotoboysEmpresa(sessao);
  const telDigitos = normalizarTelefoneDigitos(dados.telefone);
  if (telDigitos) {
    const dupTel = atual.find(
      (m) => m.id !== dados.id?.trim() && normalizarTelefoneDigitos(m.telefone) === telDigitos
    );
    if (dupTel) {
      return {
        ok: false,
        msg: `Telefone já cadastrado para o motoboy "${dupTel.apelido || dupTel.nome}".`,
        motoboys: atual
      };
    }
  }
  let maxNum = 0;
  for (const m of atual) {
    const match = String(m.id || '').match(/^MOT-0*(\d+)$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  const idFinal = dados.id?.trim() || `MOT-${String(maxNum + 1).padStart(4, '0')}`;
  const item: Motoboy = {
    id: idFinal,
    empresa_id: empId,
    nome: formatarTextoInicialMaiuscula(dados.nome || ''),
    apelido: formatarTextoInicialMaiuscula(dados.apelido || ''),
    veiculo: formatarTextoInicialMaiuscula(dados.veiculo || ''),
    placa: String(dados.placa || '').trim().toUpperCase(),
    telefone: String(dados.telefone || '').trim(),
    ativo: dados.ativo !== false
  };
  const novaLista = atual.some((m) => m.id === idFinal)
    ? atual.map((m) => (m.id === idFinal ? item : m))
    : [...atual, item];

  const client = getTenantSupabaseClient(sessao);
  await gravarChaveConfigSaas(client, `MOTOBOYS_${empId.toUpperCase()}`, `gn360_motoboys_${empId}`, novaLista);
  notificarPlanilhaPosMutacao(sessao);
  return { ok: true, msg: `Motoboy ${item.apelido || item.nome} (${item.id}) salvo!`, motoboys: novaLista };
}


export async function excluirMotoboyEmpresa(
  sessao: SessaoAtiva,
  motoboyId: string
): Promise<{ ok: boolean; msg: string; motoboys: Motoboy[] }> {
  const empId = sessao.unidadeAtivaId;
  const atual = await listarMotoboysEmpresa(sessao);
  const novaLista = atual.filter((m) => m.id !== motoboyId);
  const client = getTenantSupabaseClient(sessao);
  await gravarChaveConfigSaas(client, `MOTOBOYS_${empId.toUpperCase()}`, `gn360_motoboys_${empId}`, novaLista);
  notificarPlanilhaPosMutacao(sessao);
  return { ok: true, msg: 'Motoboy removido!', motoboys: novaLista };
}


export async function notificarMotoboyDespachoWhatsApp(
  empresa: Pick<Empresa, 'id' | 'nome'>,
  motoboy: Pick<Motoboy, 'nome' | 'apelido' | 'telefone'>,
  pedido: DeliveryPedido
): Promise<{ ok: boolean; viaApi: boolean; waUrl?: string }> {
  const digits = String(motoboy.telefone || '').replace(/\D/g, '');
  if (digits.length < 10) return { ok: false, viaApi: false };
  const numero = digits.startsWith('55') ? digits : `55${digits}`;

  const obsTxt = String(pedido.observacoes || '');
  const matchMaps = obsTxt.match(/https?:\/\/(?:maps\.google\.com|www\.google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)\S+/i);
  const linkMaps = matchMaps?.[0]
    ? matchMaps[0]
    : pedido.endereco
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pedido.endereco)}`
    : '';

  const itensTxt = (pedido.itens || [])
    .map((it) => `• ${it.quantidade}x ${it.produto_nome}`)
    .join('\n');

  const msg =
    `🛵 *NOVA ENTREGA DESIGNADA — ${empresa.nome}*\n` +
    `Motoboy: *${motoboy.apelido || motoboy.nome}*\n` +
    `Pedido: *#${pedido.pedido || pedido.id}*\n` +
    `👤 Cliente: *${pedido.cliente}*\n` +
    `📞 Tel: ${pedido.telefone || '-'}\n` +
    `📍 Endereço: *${pedido.endereco || '-'}*\n` +
    (linkMaps ? `🗺️ Localização: ${linkMaps}\n` : '') +
    `\n*Itens:*\n${itensTxt || '• Ver pedido no painel'}\n` +
    `\n💳 Pagamento: *${pedido.forma_pagamento}* | Total: *${formatarMoeda(Number(pedido.total) || 0)}*\n` +
    `💵 Sua Taxa: *${formatarMoeda(Number(pedido.taxa_entrega) || 0)}*`;

  const evoUrl = String(localStorage.getItem(`gn360_evo_url_${empresa.id}`) || '').trim();
  const evoInst = String(localStorage.getItem(`gn360_evo_inst_${empresa.id}`) || '').trim();
  const evoKey = String(localStorage.getItem(`gn360_evo_key_${empresa.id}`) || '').trim();

  if (evoUrl && evoInst && evoKey) {
    try {
      const resp = await fetch(
        `${evoUrl.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(evoInst)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: evoKey },
          body: JSON.stringify({ number: numero, text: msg })
        }
      );
      if (resp.ok) return { ok: true, viaApi: true };
    } catch (err) {
      registrarErroOperacional('dataRepository.notificarMotoboyDespachoWhatsApp', err, undefined, 'aviso');
      // fallback waUrl
    }
  }
  const waUrl = `https://wa.me/${numero}?text=${encodeURIComponent(msg)}`;
  return { ok: true, viaApi: false, waUrl };
}


export interface PixComprovanteInfo {
  status: 'AGUARDANDO_COMPROVANTE' | 'PENDENTE_CONFIRMACAO' | 'APROVADO' | 'RECUSADO';
  comprovante?: string;
  recebido_em?: string;
  canal?: string;
  chatId?: string;
  pedido?: string;
  valor?: number;
}


export async function obterMapaComprovantesPixDelivery(
  sessao: SessaoAtiva
): Promise<Record<string, PixComprovanteInfo>> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  const key = `DELIVERY_PIX_COMPROVANTES_${empId.toUpperCase()}`;
  return lerChaveConfigSaas<Record<string, PixComprovanteInfo>>(
    client,
    key,
    `gn360_del_pix_${empId}`,
    {}
  );
}


export async function aprovarOuRecusarPixDelivery(
  sessao: SessaoAtiva,
  pedido: DeliveryPedido,
  aprovar: boolean,
  extratoTexto?: string
): Promise<{ ok: boolean; msg: string; waUrl?: string }> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  const key = `DELIVERY_PIX_COMPROVANTES_${empId.toUpperCase()}`;
  const mapa = await obterMapaComprovantesPixDelivery(sessao);
  mapa[pedido.id] = {
    ...(mapa[pedido.id] || {}),
    status: aprovar ? 'APROVADO' : 'RECUSADO',
    pedido: pedido.pedido,
    valor: pedido.total
  };
  await gravarChaveConfigSaas(client, key, `gn360_del_pix_${empId}`, mapa);

  if (aprovar && pedido.status === 'PENDENTE') {
    await atualizarStatusDelivery(sessao, pedido, 'PREPARANDO', pedido.entregador);
  }

  const msgCliente = aprovar
    ? `✅ *Pagamento PIX confirmado!*\nSeu pedido #${pedido.pedido} foi aprovado e já está em preparo.\n\n${extratoTexto || ''}`.trim()
    : `❌ *Comprovante PIX não validado* para o pedido #${pedido.pedido}.\nPor favor, verifique e envie novamente o comprovante válido.`;
  const envio = await enviarMensagemCanalPedido(sessao, pedido, msgCliente);
  notificarPlanilhaPosMutacao(sessao);

  return {
    ok: true,
    waUrl: envio.waUrl,
    msg: aprovar
      ? `PIX do pedido #${pedido.pedido} aprovado e cliente notificado!`
      : `PIX do pedido #${pedido.pedido} recusado e cliente avisado.`
  };
}


export async function enviarLembretePixDelivery(
  sessao: SessaoAtiva,
  pedido: DeliveryPedido
): Promise<{ ok: boolean; msg: string; waUrl?: string }> {
  const texto =
    `⏰ *Lembrete de Pagamento PIX — ${sessao.empresa.nome}*\n` +
    `Olá, ${pedido.cliente}! Seu pedido *#${pedido.pedido}* no valor de *${formatarMoeda(pedido.total)}* está aguardando o envio do comprovante PIX.\n` +
    (sessao.empresa.chave_pix ? `🔑 Chave PIX: ${sessao.empresa.chave_pix}\n` : '') +
    `Envie o comprovante por aqui para liberarmos seu pedido!`;
  const envio = await enviarMensagemCanalPedido(sessao, pedido, texto);
  if (!envio.ok && !envio.waUrl) {
    return { ok: false, msg: 'Cliente sem telefone ou Telegram vinculado para lembrete.' };
  }
  return {
    ok: true,
    waUrl: envio.waUrl,
    msg: envio.viaApi
      ? `Lembrete de PIX enviado automaticamente para ${pedido.cliente}!`
      : `Abrindo WhatsApp para enviar lembrete PIX a ${pedido.cliente}.`
  };
}


export interface AvaliacaoAtendimento {
  id: string;
  cliente_id?: string;
  cliente_nome: string;
  telefone?: string;
  nota: number;
  comentario?: string;
  canal: string;
  data_hora: string;
}


export async function obterAvaliacoesAtendimentoEmpresa(
  sessao: SessaoAtiva
): Promise<AvaliacaoAtendimento[]> {
  const empId = sessao.unidadeAtivaId;
  const client = getTenantSupabaseClient(sessao);
  const key = `AVALIACOES_ATENDIMENTO_${empId.toUpperCase()}`;
  const lista = await lerChaveConfigSaas<AvaliacaoAtendimento[]>(
    client,
    key,
    `gn360_avaliacoes_${empId}`,
    []
  );
  return Array.isArray(lista) ? lista : [];
}

