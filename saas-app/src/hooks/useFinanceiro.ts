import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  cadastrarContaPagar, contaPagarEhComissao, contaPagarEstaCancelada,
  movimentoCaixaEstaCancelado, pagarContaPagar, receberFiado
} from '../services/dataRepository';
import { ContaPagar, ContaReceber, FormaPagamento, MovimentoCaixa, PainelSnapshot, SessaoAtiva } from '../types/domain';
import { formatarMoeda } from '../utils/formatters';
import { normalizarChavePixBCB } from '../utils/pixPayload';
import type { DocumentoFiscalLido } from '../utils/leitorDocumentosFiscais';

export type SubAbaFinanceiro = 'pagar' | 'receber' | 'caixa' | null;
export type FiltroPagar = 'TODAS_PENDENTES' | 'VENCIDAS' | 'VENCE_HOJE' | 'NO_PRAZO' | 'PAGO' | 'CANCELADO' | 'TODAS';
export type FiltroReceber = 'TODOS_PENDENTES' | 'PARCIAL' | 'QUITADO' | 'TODOS';
export type FiltroCaixa = 'TODOS' | 'ENTRADA' | 'SAIDA';

export interface FinanceiroTabProps {
  sessao: SessaoAtiva;
  snapshot: PainelSnapshot;
  subAbaInicial?: SubAbaFinanceiro;
  subAbaNavTick?: number;
  onNotify: (msg: string, tipo?: 'success' | 'error' | 'info' | 'warning') => void;
  onAtualizar: () => Promise<void>;
  onIrConferencia?: () => void;
  onIrFechamentoFiscal?: () => void;
}

export const FORMAS_PAGAMENTO_SAIDA: string[] = ['Dinheiro', 'PIX', 'Transferência', 'Boleto'];
export const FORMAS_RECEBIMENTO: FormaPagamento[] = [
  'Dinheiro',
  'PIX',
  'Cartão Débito',
  'Cartão Crédito',
  'Outro'
];

export function obterHojeYmdLocal(): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function parseDataLocalMeiaNoite(valor?: string | null): Date | null {
  if (!valor) return null;
  const txt = String(valor).trim();
  const matchYmd = txt.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchYmd) {
    return new Date(Number(matchYmd[1]), Number(matchYmd[2]) - 1, Number(matchYmd[3]));
  }
  const matchBr = txt.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (matchBr) {
    return new Date(Number(matchBr[3]), Number(matchBr[2]) - 1, Number(matchBr[1]));
  }
  const dt = new Date(txt);
  if (Number.isNaN(dt.getTime())) return null;
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

export function calcularDiasDiffVencimento(vencimento?: string | null): number {
  const dtVenc = parseDataLocalMeiaNoite(vencimento);
  if (!dtVenc) return 0;
  const hoje = parseDataLocalMeiaNoite(obterHojeYmdLocal())!;
  return Math.round((dtVenc.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
}

export function contaPagarEstaPaga(conta: ContaPagar): boolean {
  if (contaPagarEstaCancelada(conta)) return false;
  const st = String(conta.status || '').toUpperCase();
  return st === 'PAGO' || st === 'PAGA' || st === 'QUITADO';
}

export function resumoValoresFiado(conta: ContaReceber) {
  const st = String(conta.status || '').toUpperCase();
  const totalOriginal = Number(conta.valor_original ?? conta.valor ?? 0);
  const quitadoStatus = st === 'QUITADO' || st === 'PAGO' || st === 'PAGA';
  const jaPagoBruto =
    conta.valor_recebido !== undefined && conta.valor_recebido !== null
      ? Number(conta.valor_recebido)
      : quitadoStatus
        ? totalOriginal
        : 0;
  const jaPago = Math.max(0, Math.min(totalOriginal, jaPagoBruto));
  const saldoDevedor = quitadoStatus
    ? 0
    : Math.max(0, Number(conta.valor ?? totalOriginal - jaPago));
  const estaQuitado = quitadoStatus || saldoDevedor <= 0.009;
  const estaParcial = !estaQuitado && (st === 'PARCIAL' || jaPago > 0.009);
  return {
    totalOriginal,
    jaPago,
    saldoDevedor,
    estaQuitado,
    estaParcial
  };
}

export const modalOverlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(5, 8, 18, 0.78)',
  backdropFilter: 'blur(8px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
  zIndex: 85
};

export const pillBadgeStyle = (bg: string, color: string, border: string): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '3px 9px',
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 700,
  background: bg,
  color,
  border: `1px solid ${border}`
});


export function useFinanceiro({
  sessao, snapshot, subAbaInicial = null, subAbaNavTick = 0,
  onNotify, onAtualizar, onIrConferencia, onIrFechamentoFiscal
}: FinanceiroTabProps) {
  const [subAba, setSubAba] = useState<SubAbaFinanceiro>(subAbaInicial);

  useEffect(() => {
    setSubAba(subAbaInicial);
  }, [subAbaInicial, subAbaNavTick]);
  const [busy, setBusy] = useState(false);
  const isDono = String(sessao.usuario.perfil || '').toUpperCase() === 'DONO';
  const podeCancelarPagar = ['DONO', 'ADMIN'].includes(String(sessao.usuario.perfil || '').toUpperCase());
  const [movConverter, setMovConverter] = useState<MovimentoCaixa | null>(null);
  const [novaFormaConverter, setNovaFormaConverter] = useState<Exclude<FormaPagamento, 'Outro'>>('PIX');
  const [contaCancelarModal, setContaCancelarModal] = useState<ContaPagar | null>(null);
  const [motivoCancelamento, setMotivoCancelamento] = useState('');

  // Sub-aba Contas a Pagar
  const [filtroPagar, setFiltroPagar] = useState<FiltroPagar>('TODAS_PENDENTES');
  const [buscaPagar, setBuscaPagar] = useState('');
  const [modalNovaContaOpen, setModalNovaContaOpen] = useState(false);
  const [novaDescricao, setNovaDescricao] = useState('');
  const [novoFornecedor, setNovoFornecedor] = useState('');
  const [novaCategoria, setNovaCategoria] = useState('Fornecedores');
  const [novoValorPagar, setNovoValorPagar] = useState('');
  const [novoVencimento, setNovoVencimento] = useState(obterHojeYmdLocal);
  const [novaFormaPagar, setNovaFormaPagar] = useState('Boleto');
  const [novoTipoDespesa, setNovoTipoDespesa] = useState<'AVULSA' | 'FIXA'>('AVULSA');

  const [contaPagarModal, setContaPagarModal] = useState<ContaPagar | null>(null);
  const [comissoesLoteModal, setComissoesLoteModal] = useState<{
    vendedor: string;
    total: number;
    contas: ContaPagar[];
  } | null>(null);
  const [comprovanteDespesa, setComprovanteDespesa] = useState<{
    base64: string;
    mimeType: string;
    fileName: string;
  } | null>(null);
  const [formaSaidaPagamento, setFormaSaidaPagamento] = useState('PIX');

  // Sub-aba Contas a Receber
  const [filtroReceber, setFiltroReceber] = useState<FiltroReceber>('TODOS_PENDENTES');
  const [buscaReceber, setBuscaReceber] = useState('');
  const [contaReceberModal, setContaReceberModal] = useState<ContaReceber | null>(null);
  const [valorRecebimentoInput, setValorRecebimentoInput] = useState('');
  const [formaRecebimento, setFormaRecebimento] = useState<FormaPagamento>('PIX');

  // Sub-aba Caixa
  const [filtroCaixa, setFiltroCaixa] = useState<FiltroCaixa>('TODOS');
  const [buscaCaixa, setBuscaCaixa] = useState('');

  // ======================== KPIs & FILTROS CONTAS A PAGAR ========================
  const contasPagarEnriquecidas = useMemo(() => {
    return (snapshot.contasPagar || []).map((c) => {
      const paga = contaPagarEstaPaga(c);
      const cancelada = contaPagarEstaCancelada(c);
      const diasDiff = calcularDiasDiffVencimento(c.vencimento);
      return { conta: c, paga, cancelada, diasDiff };
    });
  }, [snapshot.contasPagar]);

  const kpisPagar = useMemo(() => {
    let vencidasQtd = 0;
    let vencidasVal = 0;
    let venceHojeQtd = 0;
    let venceHojeVal = 0;
    let noPrazoQtd = 0;
    let noPrazoVal = 0;
    let pagasQtd = 0;
    let pagasVal = 0;

    for (const item of contasPagarEnriquecidas) {
      if (item.cancelada) continue;
      const val = Number(item.conta.valor || 0);
      if (item.paga) {
        pagasQtd += 1;
        pagasVal += val;
      } else if (item.diasDiff < 0) {
        vencidasQtd += 1;
        vencidasVal += val;
      } else if (item.diasDiff === 0) {
        venceHojeQtd += 1;
        venceHojeVal += val;
      } else {
        noPrazoQtd += 1;
        noPrazoVal += val;
      }
    }

    return {
      vencidasQtd,
      vencidasVal,
      venceHojeQtd,
      venceHojeVal,
      noPrazoQtd,
      noPrazoVal,
      pagasQtd,
      pagasVal,
      totalPendente: vencidasVal + venceHojeVal + noPrazoVal,
      qtdPendente: vencidasQtd + venceHojeQtd + noPrazoQtd
    };
  }, [contasPagarEnriquecidas]);

  const comissoesAcumuladasPorVendedor = useMemo(() => {
    const mapa = new Map<string, { vendedor: string; total: number; contas: ContaPagar[] }>();
    for (const item of contasPagarEnriquecidas) {
      if (item.paga || item.cancelada) continue;
      if (!contaPagarEhComissao(item.conta)) continue;
      const vendRaw = String(item.conta.fornecedor || 'Vendedor').trim();
      const vendLabel = vendRaw.replace(/^Vend\.\s*/i, '') || 'Vendedor';
      const chave = vendLabel.toLowerCase();
      const atual = mapa.get(chave) || { vendedor: `Vend. ${vendLabel}`, total: 0, contas: [] };
      atual.total = Number((atual.total + (Number(item.conta.valor) || 0)).toFixed(2));
      atual.contas.push(item.conta);
      mapa.set(chave, atual);
    }
    return Array.from(mapa.values()).sort((a, b) => b.total - a.total);
  }, [contasPagarEnriquecidas]);

  const taxasMotoboyAcumuladas = useMemo(() => {
    const mapa = new Map<string, { motoboy: string; total: number; contas: ContaPagar[] }>();
    for (const item of contasPagarEnriquecidas) {
      if (item.paga || item.cancelada) continue;
      const ehTaxa =
        /^TXE-/i.test(String(item.conta.id || '')) ||
        String(item.conta.categoria || '').toLowerCase().includes('entrega') ||
        String(item.conta.descricao || '').toLowerCase().includes('taxa de entrega');
      if (!ehTaxa) continue;
      const motoNome = String(item.conta.fornecedor || 'Motoboy').trim() || 'Motoboy';
      const chave = motoNome.toLowerCase();
      const atual = mapa.get(chave) || { motoboy: motoNome, total: 0, contas: [] };
      atual.total = Number((atual.total + (Number(item.conta.valor) || 0)).toFixed(2));
      atual.contas.push(item.conta);
      mapa.set(chave, atual);
    }
    return Array.from(mapa.values()).sort((a, b) => b.total - a.total);
  }, [contasPagarEnriquecidas]);

  const contasPagarFiltradas = useMemo(() => {
    const q = buscaPagar.trim().toLowerCase();
    return contasPagarEnriquecidas
      .filter(({ conta, paga, cancelada, diasDiff }) => {
        if (filtroPagar === 'TODAS_PENDENTES' && (paga || cancelada)) return false;
        if (filtroPagar === 'VENCIDAS' && (paga || cancelada || diasDiff >= 0)) return false;
        if (filtroPagar === 'VENCE_HOJE' && (paga || cancelada || diasDiff !== 0)) return false;
        if (filtroPagar === 'NO_PRAZO' && (paga || cancelada || diasDiff <= 0)) return false;
        if (filtroPagar === 'PAGO' && !paga) return false;
        if (filtroPagar === 'CANCELADO' && !cancelada) return false;
        if (!q) return true;
        return (
          String(conta.id || '').toLowerCase().includes(q) ||
          String(conta.descricao || '').toLowerCase().includes(q) ||
          String(conta.fornecedor || '').toLowerCase().includes(q) ||
          String(conta.categoria || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aFin = a.paga || a.cancelada;
        const bFin = b.paga || b.cancelada;
        if (aFin !== bFin) return aFin ? 1 : -1;
        return a.diasDiff - b.diasDiff;
      });
  }, [contasPagarEnriquecidas, filtroPagar, buscaPagar]);

  // ======================== KPIs & FILTROS CONTAS A RECEBER ========================
  const contasReceberEnriquecidas = useMemo(() => {
    const normChave = (s?: string) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();

    const clientesMap = new Map<string, string>();
    for (const cli of snapshot.clientes || []) {
      const k = normChave(cli.nome);
      if (k && cli.telefone) clientesMap.set(k, cli.telefone);
    }
    for (const del of snapshot.delivery || []) {
      const k = normChave(del.cliente);
      if (k && del.telefone && !clientesMap.has(k)) {
        clientesMap.set(k, del.telefone);
      }
    }

    return (snapshot.contasReceber || []).map((c) => {
      const resumo = resumoValoresFiado(c);
      const nomeKey = normChave(c.cliente);
      const telefone = (nomeKey ? clientesMap.get(nomeKey) : '') || '';
      return { conta: c, telefone, ...resumo };
    });
  }, [snapshot.contasReceber, snapshot.clientes, snapshot.delivery]);

  const kpisReceber = useMemo(() => {
    let saldoAReceber = 0;
    let fiadosEmAberto = 0;
    let totalJaRecebido = 0;
    const clientesDevedores = new Set<string>();

    for (const item of contasReceberEnriquecidas) {
      totalJaRecebido += item.jaPago;
      if (!item.estaQuitado && item.saldoDevedor > 0.009) {
        saldoAReceber += item.saldoDevedor;
        fiadosEmAberto += 1;
        const chaveCli = (item.conta.cliente || item.conta.id).trim().toLowerCase();
        if (chaveCli) clientesDevedores.add(chaveCli);
      }
    }

    return {
      saldoAReceber,
      clientesComDebito: clientesDevedores.size,
      fiadosEmAberto,
      totalJaRecebido
    };
  }, [contasReceberEnriquecidas]);

  const contasReceberFiltradas = useMemo(() => {
    const q = buscaReceber.trim().toLowerCase();
    return contasReceberEnriquecidas.filter((item) => {
      if (filtroReceber === 'TODOS_PENDENTES' && item.estaQuitado) return false;
      if (filtroReceber === 'PARCIAL' && !item.estaParcial) return false;
      if (filtroReceber === 'QUITADO' && !item.estaQuitado) return false;
      if (!q) return true;
      const c = item.conta;
      return (
        String(c.id || '').toLowerCase().includes(q) ||
        String(c.cliente || '').toLowerCase().includes(q) ||
        String(item.telefone || '').toLowerCase().includes(q) ||
        String(c.comanda_origem || c.descricao || '').toLowerCase().includes(q)
      );
    });
  }, [contasReceberEnriquecidas, filtroReceber, buscaReceber]);

  // ======================== KPIs & FILTROS CAIXA ========================
  const resumoCaixa = useMemo(() => {
    let entradas = 0;
    let saidas = 0;
    for (const m of snapshot.caixa || []) {
      if (movimentoCaixaEstaCancelado(m)) continue;
      const val = Number(m.valor || 0);
      if (m.tipo === 'ENTRADA') entradas += val;
      else if (m.tipo === 'SAIDA') saidas += val;
    }
    return {
      entradas,
      saidas,
      saldoLiquido: entradas - saidas
    };
  }, [snapshot.caixa]);

  const movimentacoesFiltradas = useMemo(() => {
    const q = buscaCaixa.trim().toLowerCase();
    return (snapshot.caixa || []).filter((m: MovimentoCaixa) => {
      if (filtroCaixa !== 'TODOS' && m.tipo !== filtroCaixa) return false;
      if (!q) return true;
      return (
        String(m.descricao || '').toLowerCase().includes(q) ||
        String(m.forma_pagamento || '').toLowerCase().includes(q) ||
        String(m.origem || '').toLowerCase().includes(q) ||
        String(m.operador || '').toLowerCase().includes(q) ||
        String(m.id || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.caixa, filtroCaixa, buscaCaixa]);

  // ======================== HANDLERS ========================
  async function handleCadastrarContaPagar(e: FormEvent) {
    e.preventDefault();
    const valorNum = Number(novoValorPagar.replace(',', '.'));
    if (!novaDescricao.trim() && !novoFornecedor.trim()) {
      onNotify('Informe a descrição ou o fornecedor da conta.', 'error');
      return;
    }
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      onNotify('Informe um valor válido maior que zero.', 'error');
      return;
    }
    if (!novoVencimento) {
      onNotify('Informe a data de vencimento.', 'error');
      return;
    }

    setBusy(true);
    try {
      const res = await cadastrarContaPagar(sessao, {
        descricao: novaDescricao.trim() || novoFornecedor.trim(),
        fornecedor: novoFornecedor.trim() || novaDescricao.trim(),
        categoria: novaCategoria.trim() || 'Fornecedores',
        valor: valorNum,
        vencimento: novoVencimento,
        forma_pagamento: novaFormaPagar,
        tipo_despesa: novoTipoDespesa
      });
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setModalNovaContaOpen(false);
        setNovaDescricao('');
        setNovoFornecedor('');
        setNovoValorPagar('');
        setNovoVencimento(obterHojeYmdLocal());
        setNovaFormaPagar('Boleto');
        setNovoTipoDespesa('AVULSA');
        await onAtualizar();
      }
    } finally {
      setBusy(false);
    }
  }

  function abrirModalConfirmarPagamento(conta: ContaPagar) {
    setComissoesLoteModal(null);
    setContaPagarModal(conta);
    setComprovanteDespesa(null);
    const formaBruta = String(conta.forma_pagamento || '').trim();
    const padrao =
      formaBruta && FORMAS_PAGAMENTO_SAIDA.some((f) => f.toLowerCase() === formaBruta.toLowerCase())
        ? FORMAS_PAGAMENTO_SAIDA.find((f) => f.toLowerCase() === formaBruta.toLowerCase()) || 'PIX'
        : 'PIX';
    setFormaSaidaPagamento(padrao);
  }

  function abrirModalPagarComissoesAcumuladas(vendedor: string, total: number, contas: ContaPagar[]) {
    setContaPagarModal(null);
    setComissoesLoteModal({ vendedor, total, contas });
    setComprovanteDespesa(null);
    setFormaSaidaPagamento('PIX');
  }

  function handleSelecionarComprovanteDespesa(file: File | null | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setComprovanteDespesa({
        base64,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name || `comprovante_${Date.now()}.jpg`
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleConfirmarPagamentoConta(e: FormEvent) {
    e.preventDefault();
    if (!contaPagarModal && !comissoesLoteModal) return;
    setBusy(true);
    try {
      if (comissoesLoteModal) {
        let okCount = 0;
        let lastErr = '';
        for (let i = 0; i < comissoesLoteModal.contas.length; i++) {
          const c = comissoesLoteModal.contas[i];
          const res = await pagarContaPagar(
            sessao,
            c,
            formaSaidaPagamento,
            i === 0 ? comprovanteDespesa : null
          );
          if (res.ok) okCount++;
          else lastErr = res.msg;
        }
        onNotify(
          okCount === comissoesLoteModal.contas.length
            ? `✅ ${okCount} comissão(ões) de ${comissoesLoteModal.vendedor} (${formatarMoeda(comissoesLoteModal.total)}) pagas!`
            : `Pagas ${okCount}/${comissoesLoteModal.contas.length}. ${lastErr}`,
          okCount > 0 ? 'success' : 'error'
        );
        setComissoesLoteModal(null);
        setComprovanteDespesa(null);
        await onAtualizar();
        return;
      }

      if (!contaPagarModal) return;
      const res = await pagarContaPagar(sessao, contaPagarModal, formaSaidaPagamento, comprovanteDespesa);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setContaPagarModal(null);
        setComprovanteDespesa(null);
        await onAtualizar();
      }
    } finally {
      setBusy(false);
    }
  }

  function abrirModalReceberFiado(conta: ContaReceber) {
    const resumo = resumoValoresFiado(conta);
    setContaReceberModal(conta);
    setValorRecebimentoInput(resumo.saldoDevedor.toFixed(2));
    setFormaRecebimento('PIX');
  }

  async function handleConfirmarReceberFiado(e: FormEvent) {
    e.preventDefault();
    if (!contaReceberModal) return;
    const resumo = resumoValoresFiado(contaReceberModal);
    const valorNum = Number(valorRecebimentoInput.replace(',', '.'));
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      onNotify('Informe um valor válido para recebimento.', 'error');
      return;
    }
    if (valorNum > resumo.saldoDevedor + 0.01) {
      onNotify(
        `O valor informado (${formatarMoeda(valorNum)}) supera o saldo devedor (${formatarMoeda(resumo.saldoDevedor)}).`,
        'warning'
      );
      return;
    }

    setBusy(true);
    try {
      const res = await receberFiado(sessao, contaReceberModal, formaRecebimento, valorNum);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setContaReceberModal(null);
        await onAtualizar();
      }
    } finally {
      setBusy(false);
    }
  }

  function handleCobrarMensageiro(
    conta: ContaReceber,
    telefone: string,
    saldoDevedor: number,
    canal: 'WHATSAPP' | 'TELEGRAM'
  ) {
    const cliente = conta.cliente || 'Cliente';
    const pixNormalizada = normalizarChavePixBCB(snapshot.empresa.chave_pix || '');
    const nomeEmpresa = snapshot.empresa.nome || 'Depósito';
    const nomeRecebedor = snapshot.empresa.dono_nome || nomeEmpresa;

    const linhas = [
      `Olá *${cliente}*! Aqui é do *${nomeEmpresa}*.`,
      `Passando para lembrar do seu saldo em aberto no valor de *${formatarMoeda(saldoDevedor)}* (Ref: ${conta.id}).`
    ];
    if (pixNormalizada) {
      linhas.push('', `Chave PIX: *${pixNormalizada}* (${nomeRecebedor})`);
    }
    const texto = encodeURIComponent(linhas.join('\n'));
    const foneDigits = String(telefone || '').replace(/\D/g, '').replace(/^0+/, '');
    if (!foneDigits) {
      onNotify(
        `Cliente "${cliente}" sem telefone cadastrado. Cadastre o telefone em Administração → Clientes para abrir direto na conversa.`,
        'warning'
      );
    }
    const foneIntl = foneDigits.startsWith('55') && foneDigits.length >= 12 ? foneDigits : `55${foneDigits}`;
    const destino =
      canal === 'TELEGRAM'
        ? foneDigits
          ? `https://t.me/+${foneIntl}?text=${texto}`
          : `https://t.me/share/url?url=${encodeURIComponent(nomeEmpresa)}&text=${texto}`
        : foneDigits
        ? `https://wa.me/${foneIntl}?text=${texto}`
        : `https://wa.me/?text=${texto}`;
    window.open(destino, '_blank', 'noopener,noreferrer');
  }

  function handleAplicarDocumentoContaPagar(doc: DocumentoFiscalLido) {
    if (doc.fornecedor) setNovoFornecedor(doc.fornecedor);
    if (doc.descricao || doc.resumo) setNovaDescricao(doc.descricao || doc.resumo);
    if (doc.valor && doc.valor > 0) setNovoValorPagar(doc.valor.toFixed(2));
    if (doc.vencimento) setNovoVencimento(doc.vencimento);
    if (doc.categoriaSugerida) setNovaCategoria(doc.categoriaSugerida);
    if (doc.formaPagamento) {
      const f = doc.formaPagamento;
      if (f === 'Boleto' || f === 'PIX' || f === 'Transferência' || f === 'Dinheiro') {
        setNovaFormaPagar(f);
      } else {
        setNovaFormaPagar('Boleto');
      }
    }
    onNotify(`✅ ${doc.resumo}`, doc.tipo === 'CODIGO_DESCONHECIDO' ? 'info' : 'success');
  }

  const resumoModalFiado = contaReceberModal ? resumoValoresFiado(contaReceberModal) : null;
  const valorDigitadoFiado = Number((valorRecebimentoInput || '0').replace(',', '.')) || 0;
  const restanteAposReceber = resumoModalFiado
    ? Math.max(0, resumoModalFiado.saldoDevedor - valorDigitadoFiado)
    : 0;

  return {
    sessao, snapshot, onNotify, onAtualizar, onIrConferencia, onIrFechamentoFiscal, subAba, setSubAba, busy, setBusy, isDono, podeCancelarPagar, movConverter, setMovConverter, novaFormaConverter, setNovaFormaConverter, contaCancelarModal, setContaCancelarModal, motivoCancelamento, setMotivoCancelamento, filtroPagar, setFiltroPagar, buscaPagar, setBuscaPagar, modalNovaContaOpen, setModalNovaContaOpen, novaDescricao, setNovaDescricao, novoFornecedor, setNovoFornecedor, novaCategoria, setNovaCategoria, novoValorPagar, setNovoValorPagar, novoVencimento, setNovoVencimento, novaFormaPagar, setNovaFormaPagar, novoTipoDespesa, setNovoTipoDespesa, contaPagarModal, setContaPagarModal, comissoesLoteModal, setComissoesLoteModal, comprovanteDespesa, setComprovanteDespesa, formaSaidaPagamento, setFormaSaidaPagamento, filtroReceber, setFiltroReceber, buscaReceber, setBuscaReceber, contaReceberModal, setContaReceberModal, valorRecebimentoInput, setValorRecebimentoInput, formaRecebimento, setFormaRecebimento, filtroCaixa, setFiltroCaixa, buscaCaixa, setBuscaCaixa, kpisPagar, comissoesAcumuladasPorVendedor, taxasMotoboyAcumuladas, contasPagarFiltradas, kpisReceber, contasReceberFiltradas, resumoCaixa, movimentacoesFiltradas, resumoModalFiado, restanteAposReceber, handleCadastrarContaPagar, handleAplicarDocumentoContaPagar, abrirModalConfirmarPagamento, abrirModalPagarComissoesAcumuladas, handleSelecionarComprovanteDespesa, handleConfirmarPagamentoConta, abrirModalReceberFiado, handleConfirmarReceberFiado, handleCobrarMensageiro
  };
}
export type FinanceiroState = ReturnType<typeof useFinanceiro>;
