import { useMemo, useState } from 'react';
import { isProdutoDisponivelHoje } from '../utils/produtoDisponibilidade';
import type { Cliente, Comanda, ComandaItem, Empresa, FormaPagamento, MovimentoCaixa, Produto, SessaoAtiva } from '../types/domain';
import {
  abrirComanda, adicionarItemComanda, arquivarComandasQuitadasOuVazias,
  carregarMesasUnidadeLocal, receberEFecharComanda, registrarPagamentoParcialComanda,
  removerItemComanda, salvarMesasUnidade, trocarMesaComanda
} from '../services/dataRepository';
import { carregarConfigsExtrasLocal } from '../services/repositories/sharedRepoHelpers';
import { calcularDescontoDinheiro, parsePercentualDesconto } from '../utils/descontoDinheiro';
import { beep, beepErro } from '../utils/soundFeedback';
import { enviarExtratoAutomaticoCliente, getAutoPrintDeliveryEmpresa, imprimirCupomTermicoComanda } from '../services/thermalPrintService';

export interface ComandasTabProps {
  sessao: SessaoAtiva;
  empresa: Empresa;
  comandas: Comanda[];
  produtos: Produto[];
  clientes: Cliente[];
  caixa?: MovimentoCaixa[];
  permitirEstoqueNegativo: boolean;
  onNotify: (texto: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
  onAtualizar: () => Promise<void>;
}

export const BOTOES_PGTO: Array<{ forma: FormaPagamento; label: string }> = [
  { forma: 'Dinheiro', label: '💵 Dinheiro' },
  { forma: 'PIX', label: '💠 PIX' },
  { forma: 'Cartão Débito', label: '💳 Débito' },
  { forma: 'Cartão Crédito', label: '💳 Crédito' },
  { forma: 'Fiado', label: '🧾 Fiado' },
  { forma: 'Outro', label: '🏷️ Outro' }
];

export function useComandas({
  sessao, empresa, comandas, produtos, clientes, caixa = [],
  permitirEstoqueNegativo, onNotify, onAtualizar
}: ComandasTabProps) {
  const [clienteNovo, setClienteNovo] = useState('');
  const [mesaNova, setMesaNova] = useState('');
  const [mesasUnidade, setMesasUnidade] = useState<string[]>(() =>
    carregarMesasUnidadeLocal(sessao.unidadeAtivaId)
  );
  const [modalConfigMesasAberto, setModalConfigMesasAberto] = useState(false);
  const [modalClienteAberto, setModalClienteAberto] = useState(false);
  const [busy, setBusy] = useState(false);

  // Modal Detalhes da Comanda
  const [comandaDetalhesId, setComandaDetalhesId] = useState<string | null>(null);
  const [secaoAddAberta, setSecaoAddAberta] = useState(false);
  const [prodAddId, setProdAddId] = useState('');
  const [qtdAdd, setQtdAdd] = useState(1);
  const [unitAdd, setUnitAdd] = useState('');
  const [itemEstornar, setItemEstornar] = useState<{ comanda: Comanda; item: ComandaItem } | null>(null);

  // Modal Fechamento / Pagamento da Comanda
  const [comandaFecharId, setComandaFecharId] = useState<string | null>(null);
  const [comandaEncerrarZerada, setComandaEncerrarZerada] = useState<Comanda | null>(null);
  const [valorPagar, setValorPagar] = useState('');
  const [formaFechar, setFormaFechar] = useState<FormaPagamento>('Dinheiro');
  const [valorRecebidoDinheiro, setValorRecebidoDinheiro] = useState('');
  const [obsOutroFechar, setObsOutroFechar] = useState('');
  const [cobrarTaxa10, setCobrarTaxa10] = useState(false);
  const [taxaServicoInput, setTaxaServicoInput] = useState('0.00');
  const [descontoDinheiroInput, setDescontoDinheiroInput] = useState('');
  const [comandaEncerradaVisualizar, setComandaEncerradaVisualizar] = useState<Comanda | null>(null);
  const [promptImprimirComanda, setPromptImprimirComanda] = useState<{
    pedido: string;
    cliente: string;
    itens: Array<{ produto_nome: string; quantidade: number; preco_unitario: number; subtotal: number }>;
    totalComanda: number;
    taxaServico10: number;
    valorPagoAgora: number;
    saldoRestante: number;
    formaPagamento: string;
    vendedorNome?: string;
    parcial: boolean;
  } | null>(null);

  const perfil = String(sessao.usuario.perfil || '').toUpperCase();
  const isDonoOuAdmin = perfil === 'DONO' || perfil === 'ADMIN';
  const isVendedor = perfil === 'VENDEDOR';
  const comandasVisiveis = useMemo(() => {
    if (!isVendedor) return comandas;
    const userLogado = String(sessao.usuario.username || '').trim().toLowerCase();
    return comandas.filter((c) => String(c.operador || '').trim().toLowerCase() === userLogado);
  }, [comandas, isVendedor, sessao.usuario.username]);

  const abertas = useMemo(() => comandasVisiveis.filter((c) => c.status === 'ABERTA'), [comandasVisiveis]);
  const mapaMesasOcupadas = useMemo(() => {
    const mapa = new Map<string, Comanda>();
    for (const c of abertas) {
      const m = String(c.mesa || '').trim().toLowerCase();
      if (m) mapa.set(m, c);
    }
    return mapa;
  }, [abertas]);
  const encerradas = useMemo(() => comandasVisiveis.filter((c) => c.status !== 'ABERTA'), [comandasVisiveis]);

  const qtdQuitadasOuVazias = abertas.filter((c) => c.saldo <= 0.009 || c.total <= 0).length;

  const produtosOrdenados = useMemo(() => {
    return produtos
      .filter((p) => isProdutoDisponivelHoje(p))
      .sort((a, b) => {
        const hasA = (Number(a.estoque_atual) || 0) > 0 ? 1 : 0;
        const hasB = (Number(b.estoque_atual) || 0) > 0 ? 1 : 0;
        if (hasA !== hasB) return hasB - hasA;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [produtos]);

  const comandaDetalhes = comandaDetalhesId
    ? abertas.find((c) => c.id === comandaDetalhesId) || null
    : null;

  const comandaFechar = comandaFecharId
    ? abertas.find((c) => c.id === comandaFecharId) || null
    : null;

  function obterSaldoComanda(c: Comanda): number {
    if (c.saldo !== undefined && c.saldo !== null) {
      return Math.max(0, Number(c.saldo));
    }
    return Math.max(0, Number(c.total || 0) - Number(c.pago || 0));
  }

  function obterPagamentosComanda(c: Comanda): MovimentoCaixa[] {
    const ped = String(c.pedido || '').trim();
    if (!ped || !Array.isArray(caixa)) return [];
    const regexPed = new RegExp(`COMANDA\\s*#?0*${ped}(?!\\d)`, 'i');
    return caixa.filter((m) => {
      if (m.tipo !== 'ENTRADA') return false;
      const txt = `${m.origem || ''} ${m.descricao || ''}`;
      return regexPed.test(txt);
    });
  }

  async function handleAbrir(nomeForcado?: string) {
    const nomeFinal = (nomeForcado ?? clienteNovo).trim();
    if (!nomeFinal) {
      onNotify('Informe ou cadastre o cliente para abrir a comanda.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await abrirComanda(sessao, nomeFinal, mesaNova);
      if (res.ok && res.comanda) {
        setClienteNovo('');
        setMesaNova('');
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  function abrirDetalhes(cmd: Comanda) {
    setComandaDetalhesId(cmd.id);
    setSecaoAddAberta(false);
    setProdAddId('');
    setQtdAdd(1);
    setUnitAdd('');
  }

  function handleSelectProdutoAdd(id: string) {
    setProdAddId(id);
    const p = produtos.find((x) => x.id === id);
    if (p) {
      setUnitAdd(Number(p.preco_venda).toFixed(2));
    } else {
      setUnitAdd('');
    }
  }

  async function handleConfirmarAddItem() {
    if (!comandaDetalhes) return;
    const prod = produtos.find((p) => p.id === prodAddId);
    if (!prod) {
      onNotify('Selecione um produto para adicionar!', 'warning');
      return;
    }
    const qtd = Math.max(1, Number(qtdAdd) || 1);
    const estDisp = Number(prod.estoque_atual) || 0;
    if (!permitirEstoqueNegativo && qtd > estDisp) {
      onNotify(
        estDisp <= 0
          ? `❌ O produto "${prod.nome}" está ESGOTADO no estoque!`
          : `⚠️ Estoque insuficiente para "${prod.nome}" (${estDisp} un disponíveis).`,
        'error'
      );
      beepErro();
      return;
    }

    const unit = parseFloat(unitAdd);
    const unitPermitido = isDonoOuAdmin && unit > 0 ? unit : prod.preco_venda;
    setBusy(true);
    try {
      const res = await adicionarItemComanda(
        sessao,
        comandaDetalhes.id,
        prod,
        qtd,
        unitPermitido,
        permitirEstoqueNegativo
      );
      if (res.ok) {
        beep();
        setProdAddId('');
        setQtdAdd(1);
        setUnitAdd('');
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        beepErro();
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmarEstornoItem() {
    if (!itemEstornar) return;
    setBusy(true);
    try {
      const res = await removerItemComanda(sessao, itemEstornar.comanda, itemEstornar.item);
      if (res.ok) {
        setItemEstornar(null);
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  function acionarEncerramentoCard(cmd: Comanda) {
    const saldo = obterSaldoComanda(cmd);
    const isZerada = saldo <= 0.009 || Number(cmd.total) <= 0;
    if (isZerada) {
      setComandaEncerrarZerada(cmd);
    } else {
      abrirModalFecharComanda(cmd);
    }
  }

  function abrirModalFecharComanda(cmd: Comanda) {
    const saldo = obterSaldoComanda(cmd);
    setComandaDetalhesId(null);
    setComandaFecharId(cmd.id);
    setValorPagar(saldo > 0 ? saldo.toFixed(2) : '0.00');
    setFormaFechar('Dinheiro');
    setValorRecebidoDinheiro('');
    setObsOutroFechar('');
    setCobrarTaxa10(false);
    setTaxaServicoInput('0.00');
  }

  async function handleConfirmarEncerrarZerada() {
    if (!comandaEncerrarZerada) return;
    setBusy(true);
    try {
      const res = await receberEFecharComanda(sessao, comandaEncerrarZerada, 'Dinheiro');
      if (res.ok) {
        setComandaEncerrarZerada(null);
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  function obterValorParcialEfetivo(): number {
    const valInput = parseFloat(valorPagar) || 0;
    const valEntregue = parseFloat(valorRecebidoDinheiro) || 0;
    if (!comandaFechar) return valInput;
    const saldo = obterSaldoComanda(comandaFechar);
    // Se Valor a Pagar Agora ainda está igual ao saldo total, mas o operador digitou um Valor Entregue menor que o saldo
    if (formaFechar === 'Dinheiro' && Math.abs(valInput - saldo) < 0.009 && valEntregue > 0 && valEntregue < saldo - 0.009) {
      return valEntregue;
    }
    return valInput;
  }

  async function handleExecutarPagamentoComanda(isQuitacaoTotal: boolean) {
    if (!comandaFechar) return;
    const saldo = obterSaldoComanda(comandaFechar);
    const val = isQuitacaoTotal ? (parseFloat(valorPagar) || 0) : obterValorParcialEfetivo();

    if (formaFechar === 'Outro' && !obsOutroFechar.trim()) {
      onNotify('⚠️ Atenção: Informe a observação explicando o uso da forma "Outro" antes de continuar.', 'warning');
      return;
    }

    if (!isQuitacaoTotal) {
      if (!(val > 0)) {
        onNotify('Informe o valor a abater na comanda.', 'warning');
        return;
      }
      if (val >= saldo - 0.009) {
        onNotify('Para abater parcialmente, informe um valor menor que o saldo devedor no campo "Valor a Pagar Agora (R$)".', 'warning');
        return;
      }
      setBusy(true);
      try {
        const taxa10Parcial = Math.max(0, parseFloat(taxaServicoInput.replace(',', '.')) || 0);
        const res = await registrarPagamentoParcialComanda(
          sessao,
          comandaFechar,
          val,
          formaFechar,
          obsOutroFechar,
          taxa10Parcial
        );
        if (res.ok) {
          onNotify(res.msg, 'success');
          if (formaFechar === 'Outro') {
            onNotify('🏷️ Pagamento em "Outro" registrado! O Dono foi notificado no Telegram para conferência/conversão.', 'warning');
          }
          const novoSaldoRestante = Math.max(0, Number((saldo - val).toFixed(2)));
          setPromptImprimirComanda({
            pedido: comandaFechar.pedido,
            cliente: comandaFechar.cliente,
            itens: (comandaFechar.itens || []).map((it) => ({
              produto_nome: it.produto_nome,
              quantidade: it.quantidade,
              preco_unitario: it.preco_unitario,
              subtotal: it.subtotal
            })),
            totalComanda: comandaFechar.total,
            taxaServico10: taxa10Parcial,
            valorPagoAgora: Number((val + taxa10Parcial).toFixed(2)),
            saldoRestante: novoSaldoRestante,
            formaPagamento: formaFechar,
            vendedorNome: sessao.usuario.nome,
            parcial: novoSaldoRestante > 0.009
          });
          await onAtualizar();
          if (novoSaldoRestante <= 0.009) {
            setComandaFecharId(null);
          } else {
            setValorPagar(novoSaldoRestante.toFixed(2));
            setValorRecebidoDinheiro('');
            setObsOutroFechar('');
          }
        } else {
          onNotify(res.msg, 'error');
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const taxa10Total = Math.max(0, parseFloat(taxaServicoInput.replace(',', '.')) || 0);
      const res = await receberEFecharComanda(
        sessao,
        comandaFechar,
        formaFechar,
        obsOutroFechar,
        taxa10Total,
        descontoInfoComanda.descontoPctAplicado
      );
      if (res.ok) {
        const dadosExtrato = {
          pedido: comandaFechar.pedido,
          cliente: comandaFechar.cliente,
          itens: (comandaFechar.itens || []).map((it) => ({
            produto_nome: it.produto_nome,
            quantidade: it.quantidade,
            preco_unitario: it.preco_unitario,
            subtotal: it.subtotal
          })),
          totalComanda: comandaFechar.total,
          taxaServico10: taxa10Total,
          valorPagoAgora: totalACobrarComTaxa,
          saldoRestante: 0,
          formaPagamento: formaFechar,
          vendedorNome: sessao.usuario.nome,
          parcial: false
        };
        if (getAutoPrintDeliveryEmpresa(sessao.unidadeAtivaId)) {
          imprimirCupomTermicoComanda(dadosExtrato, empresa);
        }
        const cliMatch = clientes.find(
          (c) => String(c.nome || '').trim().toLowerCase() === String(comandaFechar.cliente || '').trim().toLowerCase()
        );
        if (cliMatch?.telefone) {
          void enviarExtratoAutomaticoCliente(empresa, {
            titulo: 'Extrato de Comanda',
            pedido: comandaFechar.pedido,
            cliente: comandaFechar.cliente,
            telefoneCliente: cliMatch.telefone,
            itens: dadosExtrato.itens,
            taxaExtra: taxa10Total,
            taxaLabel: 'Taxa de Serviço (10%)',
            total: dadosExtrato.valorPagoAgora,
            formaPagamento: formaFechar
          });
        }
        setPromptImprimirComanda(dadosExtrato);
        setComandaFecharId(null);
        onNotify(res.msg, 'success');
        if (formaFechar === 'Outro') {
          onNotify('🏷️ Pagamento em "Outro" registrado! O Dono foi notificado no Telegram para conferência/conversão.', 'warning');
        }
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleArquivarLote() {
    setBusy(true);
    try {
      const res = await arquivarComandasQuitadasOuVazias(sessao);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      await onAtualizar();
    } finally {
      setBusy(false);
    }
  }

  async function handleTrocarMesaComanda(comanda: Comanda, novaMesa: string): Promise<boolean> {
    setBusy(true);
    try {
      const res = await trocarMesaComanda(sessao, comanda, novaMesa);
      if (res.ok) {
        beep();
        onNotify(res.msg, 'success');
        await onAtualizar();
        return true;
      }
      beepErro();
      onNotify(res.msg, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleSalvarMesasUnidade(mesas: string[]): Promise<boolean> {
    setBusy(true);
    try {
      const res = await salvarMesasUnidade(sessao, mesas);
      setMesasUnidade(res.mesas);
      if (res.ok) {
        onNotify(res.msg, 'success');
        return true;
      }
      onNotify(res.msg, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const saldoModalFechar = comandaFechar ? obterSaldoComanda(comandaFechar) : 0;
  const valModalFecharNum = parseFloat(valorPagar) || 0;
  const recebidoDinNum = parseFloat(valorRecebidoDinheiro) || 0;
  const valParcialEfetivo = obterValorParcialEfetivo();
  const isParcialValido = valParcialEfetivo > 0 && valParcialEfetivo < saldoModalFechar - 0.009;
  const restanteAposModal = Math.max(0, saldoModalFechar - valParcialEfetivo);
  const taxaServicoNum = Math.max(0, parseFloat(String(taxaServicoInput).replace(',', '.')) || 0);
  const limiteDescontoDinheiro = Number(
    carregarConfigsExtrasLocal(sessao.unidadeAtivaId).descontoMaximoDinheiroPct
  ) || 0;
  const jaTeveDescontoComanda = Boolean(
    comandaFechar &&
      caixa.some(
        (m) =>
          String(m.origem || '') === 'Comanda' &&
          String(m.descricao || '').includes(`#${comandaFechar.pedido}`) &&
          String(m.descricao || '').includes('Desconto')
      )
  );
  const podeAplicarDescontoComanda = Boolean(
    comandaFechar &&
      comandaFechar.status === 'ABERTA' &&
      !isParcialValido &&
      Math.abs(valModalFecharNum - saldoModalFechar) < 0.01 &&
      formaFechar === 'Dinheiro' &&
      !jaTeveDescontoComanda
  );
  const descontoInfoComanda = calcularDescontoDinheiro(
    saldoModalFechar,
    formaFechar,
    podeAplicarDescontoComanda ? parsePercentualDesconto(descontoDinheiroInput) : 0,
    limiteDescontoDinheiro
  );
  const baseLiquidaModal = podeAplicarDescontoComanda
    ? descontoInfoComanda.totalComDesconto
    : isParcialValido
      ? valParcialEfetivo
      : valModalFecharNum;
  const totalACobrarComTaxa = Number((baseLiquidaModal + taxaServicoNum).toFixed(2));
  const trocoModal = Math.max(0, recebidoDinNum - totalACobrarComTaxa);

  const unitAddNum = parseFloat(unitAdd) || 0;
  const subtotalAddPreview = qtdAdd * unitAddNum;

  return {
    sessao, empresa, comandas, produtos, clientes, caixa, permitirEstoqueNegativo, onNotify, onAtualizar, clienteNovo, setClienteNovo, mesaNova, setMesaNova, mesasUnidade, modalConfigMesasAberto, setModalConfigMesasAberto, mapaMesasOcupadas, modalClienteAberto, setModalClienteAberto, busy, setBusy, comandaDetalhesId, setComandaDetalhesId, secaoAddAberta, setSecaoAddAberta, prodAddId, setProdAddId, qtdAdd, setQtdAdd, unitAdd, setUnitAdd, itemEstornar, setItemEstornar, comandaFecharId, setComandaFecharId, comandaEncerrarZerada, setComandaEncerrarZerada, valorPagar, setValorPagar, formaFechar, setFormaFechar, valorRecebidoDinheiro, setValorRecebidoDinheiro, obsOutroFechar, setObsOutroFechar, cobrarTaxa10, setCobrarTaxa10, taxaServicoInput, setTaxaServicoInput, descontoDinheiroInput, setDescontoDinheiroInput, limiteDescontoDinheiro, descontoInfoComanda, podeAplicarDescontoComanda, jaTeveDescontoComanda, comandaEncerradaVisualizar, setComandaEncerradaVisualizar, promptImprimirComanda, setPromptImprimirComanda, isDonoOuAdmin, isVendedor, abertas, encerradas, qtdQuitadasOuVazias, produtosOrdenados, obterSaldoComanda, obterPagamentosComanda, handleAbrir, abrirDetalhes, handleSelectProdutoAdd, handleConfirmarAddItem, handleConfirmarEstornoItem, handleTrocarMesaComanda, handleSalvarMesasUnidade, acionarEncerramentoCard, abrirModalFecharComanda, handleConfirmarEncerrarZerada, handleExecutarPagamentoComanda, handleArquivarLote, comandaDetalhes, comandaFechar, saldoModalFechar, valModalFecharNum, recebidoDinNum, valParcialEfetivo, restanteAposModal, taxaServicoNum, totalACobrarComTaxa, trocoModal, unitAddNum, subtotalAddPreview, isParcialValido
  };
}
export type ComandasState = ReturnType<typeof useComandas>;
