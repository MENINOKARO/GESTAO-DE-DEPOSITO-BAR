import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Cliente, DeliveryPedido, FormaPagamento, ItemCarrinho, Motoboy, Produto, SessaoAtiva, StatusDelivery } from '../types/domain';
import {
  atualizarStatusDelivery, criarPedidoDelivery, notificarMotoboyDespachoWhatsApp,
  obterMapaComprovantesPixDelivery, type PixComprovanteInfo
} from '../services/dataRepository';
import { carregarConfigsExtrasLocal } from '../services/repositories/sharedRepoHelpers';
import { calcularDescontoDinheiro, parsePercentualDesconto } from '../utils/descontoDinheiro';
import { beep, beepErro } from '../utils/soundFeedback';
import {
  getAutoPrintDeliveryEmpresa
} from '../services/thermalPrintService';

export interface DeliveryTabProps {
  sessao: SessaoAtiva;
  pedidos: DeliveryPedido[];
  produtos: Produto[];
  clientes: Cliente[];
  motoboys?: Motoboy[];
  permitirEstoqueNegativo: boolean;
  taxaDeliveryPadrao?: number;
  secaoInicial?: 'novo' | 'fila' | null;
  onIrAba?: (aba: 'monitor' | 'monitor_delivery') => void;
  onNotify: (texto: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
  onAtualizar: () => Promise<void>;
}

export const PROXIMO_STATUS: Record<StatusDelivery, StatusDelivery | null> = {
  PENDENTE: 'PREPARANDO',
  PREPARANDO: 'EM_ROTA',
  EM_ROTA: 'ENTREGUE',
  ENTREGUE: null,
  CANCELADO: null
};

export const LABEL_BOTAO: Record<string, string> = {
  PREPARANDO: 'Iniciar Preparo',
  EM_ROTA: '▶️ Despachar p/ Rota',
  ENTREGUE: '✅ Confirmar Entrega'
};

export function useDelivery({
  sessao, pedidos, produtos, clientes, motoboys = [], permitirEstoqueNegativo,
  taxaDeliveryPadrao = 5, secaoInicial = null, onIrAba, onNotify, onAtualizar
}: DeliveryTabProps) {
  const [secaoAtiva, setSecaoAtiva] = useState<'novo' | 'fila' | null>(secaoInicial);
  const taxaPadraoStr = (Number(taxaDeliveryPadrao) || 0).toFixed(2);
  const [autoPrint, setAutoPrint] = useState<boolean>(() => getAutoPrintDeliveryEmpresa(sessao.unidadeAtivaId));
  const [cliente, setCliente] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [localizacaoUrl, setLocalizacaoUrl] = useState('');
  const [referencia, setReferencia] = useState('');
  const [taxaEntrega, setTaxaEntrega] = useState(taxaPadraoStr);
  const [formaPgto, setFormaPgto] = useState<FormaPagamento>('Dinheiro');
  const [descontoDinheiroInput, setDescontoDinheiroInput] = useState('');
  const [entregador, setEntregador] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [itens, setItens] = useState<ItemCarrinho[]>([]);
  const [filtroFila, setFiltroFila] = useState<'PENDENTES' | 'TODOS'>('PENDENTES');
  const [modalClienteAberto, setModalClienteAberto] = useState(false);

  const perfil = String(sessao.usuario.perfil || '').toUpperCase();
  const isDonoOuAdmin = perfil === 'DONO' || perfil === 'ADMIN';

  // Mini-modal despachar entregador
  const [pedidoDespachar, setPedidoDespachar] = useState<DeliveryPedido | null>(null);
  const [entregadorDespacho, setEntregadorDespacho] = useState('');
  const [pixMapa, setPixMapa] = useState<Record<string, PixComprovanteInfo>>({});

  useEffect(() => {
    let ativo = true;
    void obterMapaComprovantesPixDelivery(sessao).then((m) => {
      if (ativo) setPixMapa(m);
    });
    return () => {
      ativo = false;
    };
  }, [sessao, pedidos.length]);

  const [busy, setBusy] = useState(false);

  const produtosOrdenados = useMemo(() => {
    return [...produtos].sort((a, b) => {
      const hasA = (Number(a.estoque_atual) || 0) > 0 ? 1 : 0;
      const hasB = (Number(b.estoque_atual) || 0) > 0 ? 1 : 0;
      if (hasA !== hasB) return hasB - hasA;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [produtos]);

  function handleSelecionarCliente(nomeDigitado: string) {
    setCliente(nomeDigitado);
    const encontrado = clientes.find((c) => c.nome.toLowerCase() === nomeDigitado.trim().toLowerCase());
    if (encontrado) {
      if (encontrado.telefone) setTelefone(encontrado.telefone);
      if (encontrado.endereco) setEndereco(encontrado.endereco);
      if (encontrado.observacao) setReferencia(encontrado.observacao);
    }
  }

  function handleCapturarGpsAtual() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('Geolocalização não disponível neste navegador/dispositivo.', 'warning');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setLocalizacaoUrl(`https://www.google.com/maps?q=${lat},${lng}`);
        onNotify('Localização GPS capturada com sucesso!', 'success');
      },
      (err) => {
        console.warn('[useDelivery] erro ao capturar GPS:', err);
        onNotify('Não foi possível obter a localização GPS. Cole o link do Google Maps manualmente.', 'warning');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const totalItens = itens.reduce((acc, i) => acc + i.quantidade * i.produto.preco_venda, 0);
  const limiteDescontoDinheiro = Number(
    carregarConfigsExtrasLocal(sessao.unidadeAtivaId).descontoMaximoDinheiroPct
  ) || 0;
  const descontoInfoDelivery = calcularDescontoDinheiro(
    totalItens,
    formaPgto,
    parsePercentualDesconto(descontoDinheiroInput),
    limiteDescontoDinheiro
  );
  const totalPedido = descontoInfoDelivery.totalComDesconto + (parseFloat(taxaEntrega) || 0);

  const pedidosOrdenados = [...pedidos].sort(
    (a, b) => new Date(a.data_hora || 0).getTime() - new Date(b.data_hora || 0).getTime()
  );
  const pedidosPendentes = pedidosOrdenados.filter((p) => !['ENTREGUE', 'CANCELADO'].includes(p.status));
  const pedidosExibidos = filtroFila === 'PENDENTES' ? pedidosPendentes : pedidosOrdenados;

  function obterEstoqueAtualProduto(prod: Produto): number {
    const encontrado = produtos.find((x) => x.id === prod.id);
    return Number(encontrado?.estoque_atual ?? prod.estoque_atual) || 0;
  }

  function adicionarProdutoDelivery(prod: Produto) {
    const estoqueDisp = obterEstoqueAtualProduto(prod);

    if (!permitirEstoqueNegativo && estoqueDisp <= 0) {
      onNotify(`❌ O produto "${prod.nome}" está ESGOTADO no estoque!`, 'error');
      beepErro();
      return;
    }

    const existente = itens.find((i) => i.produto.id === prod.id);
    if (existente && !permitirEstoqueNegativo && existente.quantidade + 1 > estoqueDisp) {
      onNotify(
        `⚠️ Limite de estoque atingido! (${estoqueDisp} un disponíveis de "${prod.nome}")`,
        'warning'
      );
      beepErro();
      return;
    }

    beep();
    setItens((prev) => {
      const idx = prev.findIndex((x) => x.produto.id === prod.id);
      if (idx >= 0) {
        return prev.map((x, k) => (k === idx ? { ...x, quantidade: x.quantidade + 1 } : x));
      }
      return [...prev, { produto: { ...prod }, quantidade: 1 }];
    });
  }

  function alterarQtdItemDelivery(prodId: string, delta: number) {
    const item = itens.find((i) => i.produto.id === prodId);
    if (!item) return;

    const novaQtd = item.quantidade + delta;
    if (novaQtd <= 0) {
      setItens((prev) => prev.filter((x) => x.produto.id !== prodId));
      return;
    }

    if (delta > 0 && !permitirEstoqueNegativo) {
      const estoqueDisp = obterEstoqueAtualProduto(item.produto);
      if (novaQtd > estoqueDisp) {
        onNotify(
          `⚠️ Limite de estoque atingido! Apenas ${estoqueDisp} un disponíveis de "${item.produto.nome}".`,
          'warning'
        );
        beepErro();
        return;
      }
    }

    setItens((prev) =>
      prev.map((x) => (x.produto.id === prodId ? { ...x, quantidade: novaQtd } : x))
    );
  }

  function removerItemDelivery(prodId: string) {
    setItens((prev) => prev.filter((x) => x.produto.id !== prodId));
  }

  async function handleCriarPedido(e: FormEvent) {
    e.preventDefault();
    if (itens.length === 0) {
      onNotify('Adicione pelo menos 1 item ao pedido de delivery.', 'warning');
      return;
    }
    if (!permitirEstoqueNegativo) {
      for (const item of itens) {
        const prodAtual = produtos.find((p) => p.id === item.produto.id);
        const est = Number(prodAtual?.estoque_atual ?? item.produto.estoque_atual) || 0;
        if (item.quantidade > est) {
          onNotify(`❌ Estoque insuficiente para "${item.produto.nome}" (${est} un disponíveis).`, 'error');
          beepErro();
          return;
        }
      }
    }

    const obsFinal = [
      referencia.trim() ? `Ref: ${referencia.trim()}` : '',
      localizacaoUrl.trim() ? `Maps: ${localizacaoUrl.trim()}` : '',
      observacoes.trim()
    ]
      .filter(Boolean)
      .join(' | ');

    setBusy(true);
    try {
      const res = await criarPedidoDelivery(
        sessao,
        {
          cliente,
          telefone,
          endereco,
          taxaEntrega: parseFloat(taxaEntrega) || 0,
          formaPagamento: formaPgto,
          entregador,
          observacoes: obsFinal,
          itens,
          descontoPct: descontoInfoDelivery.descontoPctAplicado
        },
        permitirEstoqueNegativo
      );
      if (res.ok) {
        setCliente('');
        setTelefone('');
        setEndereco('');
        setLocalizacaoUrl('');
        setReferencia('');
        setEntregador('');
        setTaxaEntrega(taxaPadraoStr);
        setDescontoDinheiroInput('');
        setObservacoes('');
        setItens([]);
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMudarStatus(ped: DeliveryPedido, novo: StatusDelivery, entregadorParam?: string) {
    if (novo === 'EM_ROTA' && entregadorParam === undefined) {
      setPedidoDespachar(ped);
      setEntregadorDespacho(ped.entregador || '');
      return;
    }
    setBusy(true);
    setPedidoDespachar(null);
    try {
      const res = await atualizarStatusDelivery(sessao, ped, novo, entregadorParam);
      if (res.ok && novo === 'EM_ROTA') {
        const motoSel = motoboys.find(
          (m) =>
            m.ativo &&
            (m.nome.toLowerCase() === String(entregadorParam || '').trim().toLowerCase() ||
              m.apelido.toLowerCase() === String(entregadorParam || '').trim().toLowerCase())
        );
        if (motoSel) {
          void notificarMotoboyDespachoWhatsApp(sessao.empresa, motoSel, ped)
            .then((notif) => {
              if (notif.ok && notif.viaApi) {
                onNotify(`📲 Motoboy ${motoSel.apelido || motoSel.nome} notificado no WhatsApp!`, 'success');
              } else if (notif.waUrl) {
                window.open(notif.waUrl, '_blank', 'noopener,noreferrer');
              }
            })
            .catch(() => null);
        }
      }
      if (res.ok && novo === 'ENTREGUE') {
        onNotify(`Pedido #${ped.pedido} entregue! Extrato e avaliação enviados ao cliente.`, 'success');
      }
      onNotify(res.msg, res.ok ? 'success' : 'error');
      setPedidoDespachar(null);
      await onAtualizar();
    } finally {
      setBusy(false);
    }
  }

  return {
    sessao, pedidos, produtos, clientes, motoboys, permitirEstoqueNegativo, onIrAba, onNotify, onAtualizar, secaoAtiva, setSecaoAtiva, autoPrint, setAutoPrint, cliente, setCliente, telefone, setTelefone, endereco, setEndereco, localizacaoUrl, setLocalizacaoUrl, handleCapturarGpsAtual, referencia, setReferencia, taxaEntrega, setTaxaEntrega, formaPgto, setFormaPgto, descontoDinheiroInput, setDescontoDinheiroInput, limiteDescontoDinheiro, descontoInfoDelivery, entregador, setEntregador, observacoes, setObservacoes, itens, setItens, filtroFila, setFiltroFila, modalClienteAberto, setModalClienteAberto, isDonoOuAdmin, pedidoDespachar, setPedidoDespachar, entregadorDespacho, setEntregadorDespacho, pixMapa, setPixMapa, busy, setBusy, produtosOrdenados, handleSelecionarCliente, totalItens, totalPedido, pedidosPendentes, pedidosExibidos, adicionarProdutoDelivery, alterarQtdItemDelivery, removerItemDelivery, handleCriarPedido, handleMudarStatus
  };
}
export type DeliveryState = ReturnType<typeof useDelivery>;
