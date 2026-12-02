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
  const [referencia, setReferencia] = useState('');
  const [taxaEntrega, setTaxaEntrega] = useState(taxaPadraoStr);
  const [formaPgto, setFormaPgto] = useState<FormaPagamento>('Dinheiro');
  const [descontoDinheiroInput, setDescontoDinheiroInput] = useState('');
  const [entregador, setEntregador] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [itens, setItens] = useState<ItemCarrinho[]>([]);
  const [produtoSelId, setProdutoSelId] = useState('');
  const [qtdSel, setQtdSel] = useState('1');
  const [unitSel, setUnitSel] = useState('');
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

  function ajustarQtdInput(delta: number) {
    const atual = parseInt(qtdSel, 10) || 1;
    setQtdSel(String(Math.max(1, atual + delta)));
  }

  function handleSelectProdutoDelivery(id: string) {
    setProdutoSelId(id);
    const p = produtosOrdenados.find((x) => x.id === id);
    if (p) {
      setUnitSel(Number(p.preco_venda).toFixed(2));
    } else {
      setUnitSel('');
    }
  }

  function adicionarItemLista() {
    const prod = produtosOrdenados.find((p) => p.id === produtoSelId);
    if (!prod) {
      onNotify('Selecione um produto para adicionar.', 'warning');
      return;
    }
    const qtd = Math.max(1, parseInt(qtdSel, 10) || 1);
    const estDisp = Number(prod.estoque_atual) || 0;
    const jaNaLista = itens.find((x) => x.produto.id === prod.id)?.quantidade || 0;

    if (!permitirEstoqueNegativo && estDisp <= 0) {
      onNotify(`❌ O produto "${prod.nome}" está ESGOTADO no estoque!`, 'error');
      beepErro();
      return;
    }
    if (!permitirEstoqueNegativo && jaNaLista + qtd > estDisp) {
      onNotify(
        `⚠️ Estoque insuficiente para "${prod.nome}"! Disponível: ${estDisp} un.`,
        'warning'
      );
      beepErro();
      return;
    }

    const parsedUnit = parseFloat(unitSel);
    const precoLancado =
      isDonoOuAdmin && !isNaN(parsedUnit) && parsedUnit > 0
        ? Number(parsedUnit.toFixed(2))
        : Number(prod.preco_venda);
    const prodComPrecoFixado: Produto = { ...prod, preco_venda: precoLancado };

    beep();
    setItens((prev) => {
      const idx = prev.findIndex((x) => x.produto.id === prod.id);
      if (idx >= 0) {
        return prev.map((x, k) => (k === idx ? { ...x, quantidade: x.quantidade + qtd } : x));
      }
      return [...prev, { produto: prodComPrecoFixado, quantidade: qtd }];
    });
    setProdutoSelId('');
    setQtdSel('1');
    setUnitSel('');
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

    const obsFinal = [referencia.trim() ? `Ref: ${referencia.trim()}` : '', observacoes.trim()]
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
    sessao, pedidos, produtos, clientes, motoboys, permitirEstoqueNegativo, onIrAba, onNotify, onAtualizar, secaoAtiva, setSecaoAtiva, autoPrint, setAutoPrint, cliente, setCliente, telefone, setTelefone, endereco, setEndereco, referencia, setReferencia, taxaEntrega, setTaxaEntrega, formaPgto, setFormaPgto, descontoDinheiroInput, setDescontoDinheiroInput, limiteDescontoDinheiro, descontoInfoDelivery, entregador, setEntregador, observacoes, setObservacoes, itens, setItens, produtoSelId, qtdSel, setQtdSel, unitSel, setUnitSel, filtroFila, setFiltroFila, modalClienteAberto, setModalClienteAberto, isDonoOuAdmin, pedidoDespachar, setPedidoDespachar, entregadorDespacho, setEntregadorDespacho, pixMapa, setPixMapa, busy, setBusy, produtosOrdenados, handleSelecionarCliente, totalItens, totalPedido, pedidosPendentes, pedidosExibidos, ajustarQtdInput, handleSelectProdutoDelivery, adicionarItemLista, removerItemDelivery, handleCriarPedido, handleMudarStatus
  };
}
export type DeliveryState = ReturnType<typeof useDelivery>;
