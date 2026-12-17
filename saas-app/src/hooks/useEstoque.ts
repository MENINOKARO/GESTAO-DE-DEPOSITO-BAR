import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Compra, DisponibilidadeProduto, Produto, SessaoAtiva } from '../types/domain';
import {
  ajustarQuantidadeEstoque, alternarAtivoProduto, analisarNotaFiscalViaAppsScript,
  avaliarExclusaoProduto, excluirProduto, extrairResumoCompra,
  listarComprasSemNf, recalcularValoresEstoque, registrarCompraEstoque,
  salvarProduto, uploadNotaFiscalCompra, type AvaliacaoExclusaoProduto
} from '../services/dataRepository';
import { isProdutoDisponivelHoje, normalizarDisponibilidadeProduto } from '../utils/produtoDisponibilidade';
import { calcularConversaoCompra } from '../utils/compraConversao';
import type { DocumentoFiscalLido } from '../utils/leitorDocumentosFiscais';
import type { ItemPendenteVinculoNf } from '../components/estoque/ItensPendentesVinculoBox';

export interface EstoqueTabProps {
  sessao: SessaoAtiva;
  produtos: Produto[];
  compras?: Compra[];
  podeEditar: boolean;
  abrirCompraAoEntrar?: boolean;
  onConsumirAbrirCompra?: () => void;
  onNotify: (texto: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
  onAtualizar: () => Promise<void>;
}

export const MARGENS_RAPIDAS = [30, 40, 50, 60, 80, 100];

export function useEstoque({
  sessao, produtos, compras = [], podeEditar,
  abrirCompraAoEntrar, onConsumirAbrirCompra, onNotify, onAtualizar
}: EstoqueTabProps) {
  const [busca, setBusca] = useState('');
  const [filtroEstoque, setFiltroEstoque] = useState<'TODOS' | 'DISPONIVEIS_HOJE' | 'CRITICO' | 'VALIDADE_PROXIMA' | 'VENCIDOS'>('TODOS');
  const [modalAberto, setModalAberto] = useState(false);
  const [modoNovo, setModoNovo] = useState(false);
  const [editId, setEditId] = useState<string>('');
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('Geral');
  const [marca, setMarca] = useState('');
  const [volume, setVolume] = useState('');
  const [precoVenda, setPrecoVenda] = useState('');
  const [custoMedio, setCustoMedio] = useState('');
  const [margemPct, setMargemPct] = useState('');
  const [estoqueAtual, setEstoqueAtual] = useState('0');
  const [estoqueMinimo, setEstoqueMinimo] = useState('5');
  const [dataValidade, setDataValidade] = useState('');
  const [ativoProduto, setAtivoProduto] = useState(true);
  const [disponibilidade, setDisponibilidade] = useState<DisponibilidadeProduto>({ modo: 'SEMPRE' });
  const [deltaAjusteModal, setDeltaAjusteModal] = useState('0');

  const [salvando, setSalvando] = useState(false);
  const [recalculando, setRecalculando] = useState(false);
  const [excluindoProduto, setExcluindoProduto] = useState(false);
  const [modalExclusaoProduto, setModalExclusaoProduto] = useState<{
    produto: Produto;
    avaliacao: AvaliacaoExclusaoProduto;
  } | null>(null);
  const isVendedor = sessao.usuario.perfil === 'VENDEDOR';
  const isDono = sessao.usuario.perfil === 'DONO';

  // Modal de Compras (Entrada de Mercadoria)
  const [modalCompraAberto, setModalCompraAberto] = useState(false);
  const [compraFornecedor, setCompraFornecedor] = useState('');
  const [compraFormaPgto, setCompraFormaPgto] = useState('Dinheiro');
  const [compraVencimento, setCompraVencimento] = useState(() => new Date().toISOString().slice(0, 10));
  const [compraObs, setCompraObs] = useState('');
  const [compraProdId, setCompraProdId] = useState('');
  const [compraQtd, setCompraQtd] = useState('1');
  const [compraCustoUnit, setCompraCustoUnit] = useState('');
  const [compraUsarConversao, setCompraUsarConversao] = useState(false);
  const [compraFatorRendimento, setCompraFatorRendimento] = useState('');
  const [compraRendimentoTotal, setCompraRendimentoTotal] = useState('');
  const [compraItens, setCompraItens] = useState<
    Array<{ produto: Produto; quantidade: number; custoUnitario: number; resumoConversao?: string }>
  >([]);
  const [itensPendentesNf, setItensPendentesNf] = useState<ItemPendenteVinculoNf[]>([]);
  const [salvandoCompra, setSalvandoCompra] = useState(false);

  // Anexo NF + OCR + Scanner QR/Código de Barras + Histórico
  const [nfArquivo, setNfArquivo] = useState<{ base64: string; mimeType: string; fileName: string; previewUrl?: string } | null>(null);
  const [analisandoNf, setAnalisandoNf] = useState(false);
  const [confirmarSemNf, setConfirmarSemNf] = useState(false);
  const [scannerAberto, setScannerAberto] = useState(false);
  const [cameraModo, setCameraModo] = useState<'FOTO' | 'SCANNER'>('SCANNER');
  const [scannerMsg, setScannerMsg] = useState('Aponte a câmera para o QR Code da NFC-e ou Código de Barras...');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackFotoRef = useRef<HTMLInputElement | null>(null);

  const [modalHistoricoCompras, setModalHistoricoCompras] = useState(false);
  const [modoVisualizacao, setModoVisualizacao] = useState<'cards' | 'tabela'>('cards');
  const [filtroHistNf, setFiltroHistNf] = useState<'SEM_NF' | 'TODAS'>('SEM_NF');
  const [compraExpandidaId, setCompraExpandidaId] = useState<string>('');
  const [anexandoParaId, setAnexandoParaId] = useState<string>('');
  const [enviandoNfTardia, setEnviandoNfTardia] = useState(false);
  const inputNfTardiaRef = useRef<HTMLInputElement | null>(null);

  const comprasSemNf = useMemo(() => listarComprasSemNf(compras), [compras]);
  const historicoComprasAgrupado = useMemo(() => {
    const mapa = new Map<
      string,
      {
        idCompra: string;
        data_hora: string;
        fornecedor: string;
        forma: string;
        nfUrl: string;
        temNf: boolean;
        operador: string;
        total: number;
        itensCount: number;
        itens: Compra[];
      }
    >();
    for (const c of compras) {
      const { idCompra, forma, nfUrl, temNf } = extrairResumoCompra(c);
      const grupoKey = `${idCompra}|${String(c.data_hora || '').slice(0, 10)}|${String(c.fornecedor || '').trim().toLowerCase()}`;
      const ex = mapa.get(grupoKey);
      if (!ex) {
        mapa.set(grupoKey, {
          idCompra,
          data_hora: c.data_hora,
          fornecedor: c.fornecedor || 'Fornecedor',
          forma,
          nfUrl,
          temNf,
          operador: c.operador || '-',
          total: Number(c.valor_total) || 0,
          itensCount: 1,
          itens: [c]
        });
      } else {
        ex.total = Number((ex.total + (Number(c.valor_total) || 0)).toFixed(2));
        ex.itensCount += 1;
        ex.itens.push(c);
        if (temNf) {
          ex.temNf = true;
          ex.nfUrl = nfUrl;
        }
      }
    }
    return Array.from(mapa.values());
  }, [compras]);

  const listaHistoricoExibida = useMemo(
    () =>
      filtroHistNf === 'SEM_NF'
        ? historicoComprasAgrupado.filter((c) => !c.temNf)
        : historicoComprasAgrupado,
    [historicoComprasAgrupado, filtroHistNf]
  );

  useEffect(() => {
    if (abrirCompraAoEntrar && podeEditar) {
      abrirModalCompra();
      onConsumirAbrirCompra?.();
    }
  }, [abrirCompraAoEntrar, podeEditar]);

  const categoriasExistentes = useMemo(() => {
    const set = new Set<string>();
    produtos.forEach((p) => {
      if (p.categoria) set.add(p.categoria);
    });
    return Array.from(set).sort();
  }, [produtos]);

  const resumoEstoque = useMemo(() => {
    let custoTotal = 0;
    let vendaTotal = 0;
    for (const p of produtos) {
      const q = Number(p.estoque_atual) || 0;
      custoTotal += q * (Number(p.custo_medio) || 0);
      vendaTotal += q * (Number(p.preco_venda) || 0);
    }
    return {
      totalProdutos: produtos.length,
      custoTotal,
      vendaTotal,
      lucroPotencial: vendaTotal - custoTotal
    };
  }, [produtos]);

  function diasParaValidade(dataValidade?: string): number | null {
    if (!dataValidade) return null;
    const ms = new Date(`${dataValidade}T12:00:00`).getTime();
    if (Number.isNaN(ms)) return null;
    return Math.ceil((ms - Date.now()) / 86400000);
  }

  const contagemFiltros = useMemo(() => {
    let disponiveisHoje = 0;
    let critico = 0;
    let valProx = 0;
    let vencidos = 0;
    for (const p of produtos) {
      if (isProdutoDisponivelHoje(p)) disponiveisHoje += 1;
      if (p.estoque_atual <= p.estoque_minimo) critico += 1;
      const d = diasParaValidade(p.data_validade);
      if (d !== null && p.estoque_atual > 0) {
        if (d <= 0) vencidos += 1;
        else if (d <= 15) valProx += 1;
      }
    }
    return { disponiveisHoje, critico, valProx, vencidos };
  }, [produtos]);

  const filtradosOrdenados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const filtrados = produtos.filter((p) => {
      if (q) {
        const matchTexto =
          p.nome.toLowerCase().includes(q) ||
          p.categoria.toLowerCase().includes(q) ||
          String(p.id).toLowerCase().includes(q);
        if (!matchTexto) return false;
      }
      if (filtroEstoque === 'DISPONIVEIS_HOJE') return isProdutoDisponivelHoje(p);
      if (filtroEstoque === 'CRITICO') return p.estoque_atual <= p.estoque_minimo;
      if (filtroEstoque === 'VALIDADE_PROXIMA') {
        const d = diasParaValidade(p.data_validade);
        return d !== null && d > 0 && d <= 15 && p.estoque_atual > 0;
      }
      if (filtroEstoque === 'VENCIDOS') {
        const d = diasParaValidade(p.data_validade);
        return d !== null && d <= 0 && p.estoque_atual > 0;
      }
      return true;
    });

    if (filtroEstoque === 'VALIDADE_PROXIMA' || filtroEstoque === 'VENCIDOS') {
      return filtrados.sort((a, b) => {
        const da = diasParaValidade(a.data_validade) ?? 99999;
        const db = diasParaValidade(b.data_validade) ?? 99999;
        return da - db;
      });
    }

    // Estoque > 0 primeiro, depois esgotados; ordem alfabética
    return filtrados.sort((a, b) => {
      const hasA = (Number(a.estoque_atual) || 0) > 0 ? 1 : 0;
      const hasB = (Number(b.estoque_atual) || 0) > 0 ? 1 : 0;
      if (hasA !== hasB) return hasB - hasA;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [produtos, busca, filtroEstoque]);

  const custoNum = parseFloat(custoMedio) || 0;
  const vendaNum = parseFloat(precoVenda) || 0;
  const lucroUnitPreview = vendaNum - custoNum;
  const margemPreviewNum = custoNum > 0 ? ((vendaNum - custoNum) / custoNum) * 100 : parseFloat(margemPct) || 0;

  function calcularMargemDeValores(custo: number, venda: number): string {
    if (!(custo > 0)) return '0.0';
    return (((venda - custo) / custo) * 100).toFixed(1);
  }

  function handleCustoChange(val: string) {
    setCustoMedio(val);
    const c = parseFloat(val) || 0;
    const m = parseFloat(margemPct);
    const v = parseFloat(precoVenda) || 0;
    if (c > 0 && !Number.isNaN(m) && m > 0) {
      setPrecoVenda((c * (1 + m / 100)).toFixed(2));
    } else if (c > 0 && v > 0) {
      setMargemPct(calcularMargemDeValores(c, v));
    }
  }

  function handleVendaChange(val: string) {
    setPrecoVenda(val);
    const c = parseFloat(custoMedio) || 0;
    const v = parseFloat(val) || 0;
    if (c > 0) {
      setMargemPct(calcularMargemDeValores(c, v));
    }
  }

  function handleMargemChange(val: string) {
    setMargemPct(val);
    const c = parseFloat(custoMedio) || 0;
    const m = parseFloat(val);
    if (c > 0 && !Number.isNaN(m)) {
      setPrecoVenda((c * (1 + m / 100)).toFixed(2));
    }
  }

  function aplicarMargemRapida(pct: number) {
    if (!(custoNum > 0)) {
      onNotify('Informe o Custo Médio antes de aplicar uma margem rápida.', 'warning');
      return;
    }
    setMargemPct(String(pct));
    setPrecoVenda((custoNum * (1 + pct / 100)).toFixed(2));
  }

  function carregarProdutoNoModal(p: Produto) {
    setEditId(p.id);
    setNome(p.nome);
    setCategoria(p.categoria || 'Geral');
    setMarca(p.marca || '');
    setVolume(p.volume || '');
    setPrecoVenda(Number(p.preco_venda).toFixed(2));
    setCustoMedio(Number(p.custo_medio).toFixed(2));
    setMargemPct(calcularMargemDeValores(p.custo_medio, p.preco_venda));
    setEstoqueAtual(String(p.estoque_atual));
    setEstoqueMinimo(String(p.estoque_minimo));
    setDataValidade(p.data_validade || '');
    setAtivoProduto(p.ativo !== false);
    setDisponibilidade(normalizarDisponibilidadeProduto(p.disponibilidade));
    setDeltaAjusteModal('0');
  }

  function abrirModalNovoProduto() {
    if (!podeEditar) {
      onNotify('Apenas Gerentes, Donos e Administradores podem cadastrar novos produtos.', 'error');
      return;
    }
    setModoNovo(true);
    setEditId('');
    setNome('');
    setCategoria('Geral');
    setMarca('');
    setVolume('');
    setPrecoVenda('');
    setCustoMedio('');
    setMargemPct('');
    setEstoqueAtual('0');
    setEstoqueMinimo('5');
    setDataValidade('');
    setAtivoProduto(true);
    setDisponibilidade({ modo: 'SEMPRE' });
    setDeltaAjusteModal('0');
    setModalAberto(true);
  }

  function abrirModalGestaoProduto(p: Produto) {
    setModoNovo(false);
    carregarProdutoNoModal(p);
    setModalAberto(true);
  }

  async function handleAlternarAtivoProduto(p: Produto) {
    if (!podeEditar) return;
    setSalvando(true);
    try {
      const novoAtivo = p.ativo === false;
      const res = await alternarAtivoProduto(sessao, p.id, novoAtivo);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await onAtualizar();
    } finally {
      setSalvando(false);
    }
  }

  function handleSolicitarExclusaoProduto() {
    if (!isDono || modoNovo || !editId) return;
    const prod = produtos.find((x) => x.id === editId);
    if (!prod) return;
    const produtoAtualizado: Produto = {
      ...prod,
      estoque_atual: parseFloat(estoqueAtual) || 0,
      data_validade: dataValidade.trim() || prod.data_validade
    };
    const avaliacao = avaliarExclusaoProduto(produtoAtualizado);
    setModalExclusaoProduto({ produto: produtoAtualizado, avaliacao });
  }

  async function handleConfirmarExclusaoProduto() {
    if (!isDono || !modalExclusaoProduto || !modalExclusaoProduto.avaliacao.permitido) return;
    setExcluindoProduto(true);
    try {
      const res = await excluirProduto(sessao, modalExclusaoProduto.produto);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        setModalExclusaoProduto(null);
        setModalAberto(false);
        await onAtualizar();
      }
    } finally {
      setExcluindoProduto(false);
    }
  }

  async function handleSalvar(e: FormEvent) {
    e.preventDefault();
    if (!podeEditar || !nome.trim()) return;
    setSalvando(true);
    try {
      const res = await salvarProduto(sessao, {
        id: modoNovo ? undefined : editId,
        nome,
        categoria,
        marca,
        volume,
        preco_venda: parseFloat(precoVenda) || 0,
        custo_medio: parseFloat(custoMedio) || 0,
        estoque_atual: parseFloat(estoqueAtual) || 0,
        estoque_minimo: parseFloat(estoqueMinimo) || 0,
        data_validade: dataValidade.trim(),
        ativo: ativoProduto,
        disponibilidade
      });
      if (res.ok) {
        setModalAberto(false);
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setSalvando(false);
    }
  }

  async function handleAplicarAjusteSaldoModal() {
    if (!podeEditar || modoNovo || !editId) return;
    const delta = parseFloat(deltaAjusteModal) || 0;
    if (delta === 0) {
      onNotify('Informe uma quantidade diferente de zero para ajustar o saldo.', 'warning');
      return;
    }
    const atualNum = parseFloat(estoqueAtual) || 0;
    const novaQtd = Math.max(0, atualNum + delta);
    setSalvando(true);
    try {
      const res = await ajustarQuantidadeEstoque(sessao, editId, novaQtd);
      if (res.ok) {
        setEstoqueAtual(String(novaQtd));
        setDeltaAjusteModal('0');
        onNotify(`Saldo ajustado: ${atualNum} → ${novaQtd} un`, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setSalvando(false);
    }
  }

  async function handleRecalcularValores() {
    setRecalculando(true);
    try {
      const res = await recalcularValoresEstoque(sessao, produtos);
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) await onAtualizar();
    } finally {
      setRecalculando(false);
    }
  }

  function fecharScannerCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerAberto(false);
  }

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  function lerArquivoComoBase64(file: File): Promise<{ base64: string; mimeType: string; fileName: string; previewUrl?: string }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
        resolve({
          base64,
          mimeType: file.type || 'image/jpeg',
          fileName: file.name || 'nota_fiscal.jpg',
          previewUrl: file.type.startsWith('image/') ? result : undefined
        });
      };
      reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
      reader.readAsDataURL(file);
    });
  }

  function mapearFormaPgtoLida(formaRaw?: string): string {
    const f = String(formaRaw || '').toUpperCase();
    if (f.includes('PIX')) return 'PIX';
    if (f.includes('DEBITO') || f.includes('DÉBITO')) return 'Cartão Débito';
    if (f.includes('CREDITO') || f.includes('CRÉDITO') || f.includes('CARTAO') || f.includes('CARTÃO')) return 'Cartão Crédito';
    if (f.includes('BOLETO')) return 'Boleto';
    if (f.includes('CONSIGNADO')) return 'Consignado';
    if (f.includes('PRAZO')) return 'A Prazo';
    return 'Dinheiro';
  }

  function encontrarProdutoCatalogo(nomeSugerido: string, nomeLido: string): Produto | undefined {
    const norm = (s: string) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .trim();
    const alvo1 = norm(nomeSugerido);
    const alvo2 = norm(nomeLido);
    return (
      produtos.find((p) => norm(p.nome) === alvo1) ||
      produtos.find((p) => norm(p.nome) === alvo2) ||
      produtos.find((p) => alvo1 && norm(p.nome).includes(alvo1)) ||
      produtos.find((p) => alvo2 && norm(p.nome).includes(alvo2))
    );
  }

  async function processarDadosArquivoNf(dadosArq: { base64: string; mimeType: string; fileName: string; previewUrl?: string }) {
    setNfArquivo(dadosArq);
    setConfirmarSemNf(false);
    setAnalisandoNf(true);
    onNotify('🤖 Lendo Nota Fiscal (OCR + QR Code)... aguarde alguns segundos.', 'info');
    try {
      const res = await analisarNotaFiscalViaAppsScript(sessao, dadosArq.base64, dadosArq.mimeType, dadosArq.fileName);
      if (res.ok) {
        if (res.fornecedor) {
          setCompraFornecedor(res.fornecedor);
        }
        if (res.forma_pagamento) {
          setCompraFormaPgto(mapearFormaPgtoLida(res.forma_pagamento));
        }
        const obsParts = [
          res.numero_nf ? `NF ${res.numero_nf}` : '',
          res.chave_acesso ? `Chave: ${res.chave_acesso}` : '',
          res.observacao || ''
        ].filter(Boolean);
        if (obsParts.length > 0) setCompraObs(obsParts.join(' | '));

        if (Array.isArray(res.itens) && res.itens.length > 0) {
          const novosItens: Array<{ produto: Produto; quantidade: number; custoUnitario: number }> = [];
          const pendentes: ItemPendenteVinculoNf[] = [];
          for (const it of res.itens) {
            const match = encontrarProdutoCatalogo(it.produto_sugerido, it.produto_lido);
            if (match) {
              const ex = novosItens.find((x) => x.produto.id === match.id);
              if (ex) {
                ex.quantidade = Number((ex.quantidade + (Number(it.qtd) || 1)).toFixed(2));
              } else {
                novosItens.push({
                  produto: match,
                  quantidade: Number(it.qtd) || 1,
                  custoUnitario: Number(it.unit) || 0
                });
              }
            } else {
              pendentes.push({
                idTemp: `nf-${Date.now()}-${pendentes.length}`,
                nomeLido: String(it.produto_lido || it.produto_sugerido || 'Item da NF'),
                quantidade: Number(it.qtd) || 1,
                custoUnitario: Number(it.unit) || 0,
                produtoSelecionadoId: ''
              });
            }
          }
          if (novosItens.length > 0) {
            setCompraItens(novosItens);
          }
          setItensPendentesNf(pendentes);
          onNotify(
            `✅ Nota Fiscal lida! ${novosItens.length} item(ns) preenchido(s) automaticamente.` +
              (pendentes.length > 0 ? ` (${pendentes.length} item(ns) pendente(s) de vínculo abaixo.)` : ''),
            pendentes.length > 0 ? 'warning' : 'success'
          );
        } else {
          onNotify('✅ Nota Fiscal anexada e cabeçalho preenchido! Adicione os itens abaixo.', 'success');
        }
      } else {
        onNotify(`📎 Nota anexada, mas leitura automática indisponível: ${res.msg || 'preencha os itens manualmente.'}`, 'warning');
      }
    } finally {
      setAnalisandoNf(false);
    }
  }

  async function handleSelecionarArquivoNf(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dadosArq = await lerArquivoComoBase64(file);
      await processarDadosArquivoNf(dadosArq);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao ler arquivo da NF.', 'error');
    }
  }

  async function abrirCameraParaFoto() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      fallbackFotoRef.current?.click();
      return;
    }
    fecharScannerCamera();
    setCameraModo('FOTO');
    setScannerAberto(true);
    setScannerMsg('Iniciando câmera para foto...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }
      });
      streamRef.current = stream;
      window.setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          void videoRef.current.play();
        }
      }, 60);
      setScannerMsg('Enquadre a Nota Fiscal e clique em "📸 Capturar Foto"');
    } catch {
      fecharScannerCamera();
      fallbackFotoRef.current?.click();
    }
  }

  async function capturarFotoDaCamera() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      onNotify('Aguarde a imagem da câmera carregar.', 'warning');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const base64 = dataUrl.split(',')[1] || '';
    fecharScannerCamera();
    await processarDadosArquivoNf({
      base64,
      mimeType: 'image/jpeg',
      fileName: `NF_FOTO_${Date.now()}.jpg`,
      previewUrl: dataUrl
    });
  }

  async function abrirScannerQrOuBarras() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onNotify('Câmera não disponível neste navegador. Use "📁 Buscar Arquivo".', 'warning');
      return;
    }
    fecharScannerCamera();
    setCameraModo('SCANNER');
    setScannerAberto(true);
    setScannerMsg('Iniciando câmera...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const DetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => {
          detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }).BarcodeDetector;
      if (!DetectorCtor) {
        setScannerMsg('Leitor ao vivo indisponível neste navegador — use "📷 Tirar Foto" para leitura por IA.');
        return;
      }
      setScannerMsg('Aponte para o QR Code da NFC-e ou Código de Barras...');
      const detector = new DetectorCtor({
        formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'itf']
      });
      const loop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            const raw = String(codes[0].rawValue).trim();
            fecharScannerCamera();
            const chaveMatch = raw.match(/\b(\d{44})\b/);
            if (chaveMatch) {
              setCompraObs((prev) => (prev ? `${prev} | Chave: ${chaveMatch[1]}` : `Chave NF-e: ${chaveMatch[1]}`));
              onNotify(`✅ Chave de Acesso (44 dígitos) lida: ${chaveMatch[1]}`, 'success');
            } else {
              const prodMatch = produtos.find(
                (p) => String(p.id).toUpperCase() === raw.toUpperCase() || p.nome.toUpperCase().includes(raw.toUpperCase())
              );
              if (prodMatch) {
                handleSelecionarProdCompra(prodMatch.id);
                onNotify(`✅ Produto localizado pelo código: ${prodMatch.nome}`, 'success');
              } else {
                setCompraObs((prev) => (prev ? `${prev} | Cód: ${raw}` : `Cód/QR: ${raw}`));
                onNotify(`📲 Código lido e preenchido nas observações: ${raw.slice(0, 60)}`, 'info');
              }
            }
            return;
          }
        } catch {
          // ignore frame decode error
        }
        if (streamRef.current) {
          window.setTimeout(() => void loop(), 300);
        }
      };
      void loop();
    } catch {
      setScannerMsg('Não foi possível acessar a câmera. Use "📷 Tirar Foto" ou "📁 Buscar Arquivo".');
    }
  }

  async function handleAnexarNfTardiaChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !anexandoParaId) return;
    setEnviandoNfTardia(true);
    try {
      const dadosArq = await lerArquivoComoBase64(file);
      const res = await uploadNotaFiscalCompra(
        sessao,
        anexandoParaId,
        dadosArq.base64,
        dadosArq.mimeType,
        dadosArq.fileName
      );
      if (res.ok) {
        onNotify(res.msg, 'success');
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setEnviandoNfTardia(false);
      setAnexandoParaId('');
    }
  }

  function abrirModalCompra() {
    if (!podeEditar) {
      onNotify('Apenas Gerentes, Donos e Administradores podem registrar compras.', 'error');
      return;
    }
    const primeiroProd = produtos[0];
    setCompraFornecedor('');
    setCompraFormaPgto('Dinheiro');
    setCompraVencimento(new Date().toISOString().slice(0, 10));
    setCompraObs('');
    setCompraProdId(primeiroProd ? primeiroProd.id : '');
    setCompraQtd('');
    setCompraCustoUnit('');
    setCompraUsarConversao(false);
    setCompraFatorRendimento('');
    setCompraRendimentoTotal('');
    setCompraItens([]);
    setItensPendentesNf([]);
    setNfArquivo(null);
    setConfirmarSemNf(false);
    fecharScannerCamera();
    setModalCompraAberto(true);
  }

  const historicoFornecedoresCompra = useMemo(
    () =>
      compras
        .filter((c) => Boolean(c.fornecedor))
        .map((c) => ({ nome: c.fornecedor, obs: c.nota_fiscal || '' })),
    [compras]
  );

  function handleAplicarDocumentoCompra(doc: DocumentoFiscalLido) {
    if (doc.fornecedor) setCompraFornecedor(doc.fornecedor);
    if (doc.formaPagamento) setCompraFormaPgto(mapearFormaPgtoLida(doc.formaPagamento));
    if (doc.vencimento) {
      setCompraVencimento(doc.vencimento);
      if (!doc.formaPagamento) setCompraFormaPgto('Boleto');
    }

    const obsParts = [
      doc.numeroNf ? `NF ${doc.numeroNf}` : '',
      doc.cnpj ? `CNPJ ${doc.cnpj}` : '',
      doc.chaveAcesso ? `Chave: ${doc.chaveAcesso}` : '',
      !doc.chaveAcesso && doc.tipo !== 'CODIGO_DESCONHECIDO' ? doc.resumo : ''
    ].filter(Boolean);
    if (obsParts.length > 0) {
      setCompraObs(obsParts.join(' | '));
    }

    if (doc.tipo === 'XML_NFE' && Array.isArray(doc.itens) && doc.itens.length > 0) {
      const novosItens: Array<{ produto: Produto; quantidade: number; custoUnitario: number }> = [];
      const pendentes: ItemPendenteVinculoNf[] = [];
      for (const it of doc.itens) {
        const matchEan = it.ean
          ? produtos.find((p) => String(p.id).toUpperCase() === it.ean?.toUpperCase())
          : undefined;
        const match = matchEan || encontrarProdutoCatalogo(it.nome, it.nome);
        if (match) {
          const ex = novosItens.find((x) => x.produto.id === match.id);
          if (ex) {
            ex.quantidade = Number((ex.quantidade + it.quantidade).toFixed(2));
          } else {
            novosItens.push({
              produto: match,
              quantidade: it.quantidade,
              custoUnitario: it.valorUnitario
            });
          }
        } else {
          pendentes.push({
            idTemp: `xml-${Date.now()}-${pendentes.length}`,
            nomeLido: it.nome,
            quantidade: it.quantidade,
            custoUnitario: it.valorUnitario,
            produtoSelecionadoId: ''
          });
        }
      }
      if (novosItens.length > 0) setCompraItens(novosItens);
      setItensPendentesNf(pendentes);
      onNotify(
        `✅ XML importado! ${novosItens.length} item(ns) vinculados` +
          (pendentes.length > 0 ? ` e ${pendentes.length} aguardando vínculo abaixo.` : '.'),
        pendentes.length > 0 ? 'warning' : 'success'
      );
      return;
    }

    if (doc.tipo === 'CODIGO_DESCONHECIDO') {
      const raw = doc.codigoOriginal;
      const prodMatch = produtos.find(
        (p) =>
          String(p.id).toUpperCase() === raw.toUpperCase() ||
          p.nome.toUpperCase().includes(raw.toUpperCase())
      );
      if (prodMatch) {
        handleSelecionarProdCompra(prodMatch.id);
        onNotify(`✅ Produto localizado pelo código: ${prodMatch.nome}`, 'success');
      } else {
        setCompraObs((prev) => (prev ? `${prev} | Cód: ${raw}` : `Cód/QR: ${raw}`));
        onNotify(`📲 Código lido: ${raw.slice(0, 60)}`, 'info');
      }
      return;
    }

    onNotify(`✅ ${doc.resumo}`, 'success');
  }

  function handleSelecionarProdutoPendenteNf(idTemp: string, produtoId: string) {
    setItensPendentesNf((prev) =>
      prev.map((it) => (it.idTemp === idTemp ? { ...it, produtoSelecionadoId: produtoId } : it))
    );
  }

  function handleVincularItemPendenteNf(idTemp: string) {
    const alvo = itensPendentesNf.find((x) => x.idTemp === idTemp);
    if (!alvo || !alvo.produtoSelecionadoId) return;
    const prod = produtos.find((p) => p.id === alvo.produtoSelecionadoId);
    if (!prod) return;
    setCompraItens((prev) => {
      const idx = prev.findIndex((x) => x.produto.id === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantidade: Number((next[idx].quantidade + alvo.quantidade).toFixed(2)),
          custoUnitario: alvo.custoUnitario
        };
        return next;
      }
      return [...prev, { produto: prod, quantidade: alvo.quantidade, custoUnitario: alvo.custoUnitario }];
    });
    setItensPendentesNf((prev) => prev.filter((x) => x.idTemp !== idTemp));
    onNotify(`✅ "${alvo.nomeLido}" vinculado a ${prod.nome}.`, 'success');
  }

  function handleRemoverItemPendenteNf(idTemp: string) {
    setItensPendentesNf((prev) => prev.filter((x) => x.idTemp !== idTemp));
  }

  function handleSelecionarProdCompra(prodId: string) {
    setCompraProdId(prodId);
  }

  function handleCompraQtdChange(valor: string) {
    setCompraQtd(valor);
    if (compraUsarConversao) {
      const qtd = parseFloat(valor.replace(',', '.')) || 0;
      const fator = parseFloat(compraFatorRendimento.replace(',', '.')) || 0;
      if (qtd > 0 && fator > 0) {
        setCompraRendimentoTotal(String(Number((qtd * fator).toFixed(2))));
      }
    }
  }

  function handleCompraFatorRendimentoChange(valor: string) {
    setCompraFatorRendimento(valor);
    const qtd = parseFloat(compraQtd.replace(',', '.')) || 0;
    const fator = parseFloat(valor.replace(',', '.')) || 0;
    if (qtd > 0 && fator > 0) {
      setCompraRendimentoTotal(String(Number((qtd * fator).toFixed(2))));
    } else if (!valor.trim()) {
      setCompraRendimentoTotal('');
    }
  }

  function handleCompraRendimentoTotalChange(valor: string) {
    setCompraRendimentoTotal(valor);
    const qtd = parseFloat(compraQtd.replace(',', '.')) || 0;
    const total = parseFloat(valor.replace(',', '.')) || 0;
    if (qtd > 0 && total > 0) {
      setCompraFatorRendimento(String(Number((total / qtd).toFixed(4))));
    } else if (!valor.trim()) {
      setCompraFatorRendimento('');
    }
  }

  function handleAdicionarItemCompra() {
    const prod = produtos.find((p) => p.id === compraProdId);
    if (!prod) {
      onNotify('Selecione um produto válido.', 'warning');
      return;
    }
    const qtd = parseFloat(compraQtd.replace(',', '.')) || 0;
    const custo = parseFloat(compraCustoUnit.replace(',', '.'));
    if (qtd <= 0 || Number.isNaN(custo) || custo < 0) {
      onNotify('Informe uma quantidade maior que zero e um custo unitário válido.', 'warning');
      return;
    }

    let qtdFinal = qtd;
    let custoFinal = custo;
    let resumoConversao: string | undefined;

    if (compraUsarConversao) {
      const fator = parseFloat(compraFatorRendimento.replace(',', '.')) || 0;
      const totalPorcoes = parseFloat(compraRendimentoTotal.replace(',', '.')) || 0;
      const conv = calcularConversaoCompra({
        quantidadeComprada: qtd,
        fatorRendimento: fator,
        rendimentoTotal: totalPorcoes > 0 ? totalPorcoes : undefined,
        custoUnitarioCompra: custo
      });
      if (conv.quantidadeEstoqueFinal <= 0) {
        onNotify('Informe o rendimento por unidade ou o total de porções para converter a entrada.', 'warning');
        return;
      }
      qtdFinal = conv.quantidadeEstoqueFinal;
      custoFinal = conv.custoUnitarioEstoque;
      resumoConversao = conv.resumoConversao;
    }

    setCompraItens((prev) => {
      const idx = prev.findIndex((x) => x.produto.id === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantidade: Number((next[idx].quantidade + qtdFinal).toFixed(2)),
          custoUnitario: custoFinal,
          resumoConversao: resumoConversao || next[idx].resumoConversao
        };
        return next;
      }
      return [...prev, { produto: prod, quantidade: qtdFinal, custoUnitario: custoFinal, resumoConversao }];
    });
    setCompraQtd('');
    setCompraCustoUnit('');
    setCompraFatorRendimento('');
    setCompraRendimentoTotal('');
  }

  async function executarEnvioCompra() {
    setSalvandoCompra(true);
    try {
      const notasConversao = compraItens
        .filter((it) => Boolean(it.resumoConversao))
        .map((it) => `${it.produto.nome}: ${it.resumoConversao}`);
      const observacaoFinal = [compraObs.trim(), ...notasConversao].filter(Boolean).join(' | ');
      const res = await registrarCompraEstoque(sessao, {
        fornecedor: compraFornecedor,
        formaPagamento: compraFormaPgto,
        vencimento: compraVencimento,
        observacao: observacaoFinal,
        itens: compraItens,
        nfArquivo,
        comprasSemNfAtuais: comprasSemNf.length
      });
      if (res.ok) {
        fecharScannerCamera();
        setModalCompraAberto(false);
        setConfirmarSemNf(false);
        onNotify(res.msg, 'success');
        if (res.semNf) {
          const perfilUpper = String(sessao.usuario.perfil || '').toUpperCase();
          onNotify(
            perfilUpper === 'GERENTE'
              ? `⚠️ Compra ${res.idCompra} salva SEM Nota Fiscal! O Dono foi notificado no Telegram. Anexe a nota assim que possível.`
              : `⚠️ Alerta: Compra ${res.idCompra} salva SEM Nota Fiscal anexada! Lembre-se de anexar em "Notas / Compras".`,
            'warning'
          );
        }
        await onAtualizar();
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setSalvandoCompra(false);
    }
  }

  async function handleConfirmarCompra(e: FormEvent) {
    e.preventDefault();
    if (!podeEditar) return;
    if (!compraFornecedor.trim()) {
      onNotify('Informe o nome do fornecedor.', 'warning');
      return;
    }
    if (compraItens.length === 0) {
      onNotify('Adicione pelo menos 1 produto na lista da compra.', 'warning');
      return;
    }
    if (!nfArquivo && !confirmarSemNf) {
      setConfirmarSemNf(true);
      return;
    }
    await executarEnvioCompra();
  }

  const totalCompraModal = compraItens.reduce(
    (s, it) => s + Number((it.quantidade * it.custoUnitario).toFixed(2)),
    0
  );
  const compraIsPrazo = /BOLETO|CONSIGNADO|PRAZO/i.test(compraFormaPgto);

  const novoSaldoPreview = Math.max(0, (parseFloat(estoqueAtual) || 0) + (parseFloat(deltaAjusteModal) || 0));

  return {
    sessao, produtos, compras, podeEditar, onNotify, onAtualizar, isVendedor, isDono, busca, setBusca, filtroEstoque, setFiltroEstoque, modalAberto, setModalAberto, modoNovo, editId, nome, setNome, categoria, setCategoria, marca, setMarca, volume, setVolume, precoVenda, custoMedio, margemPct, estoqueAtual, setEstoqueAtual, estoqueMinimo, setEstoqueMinimo, dataValidade, setDataValidade, ativoProduto, setAtivoProduto, disponibilidade, setDisponibilidade, deltaAjusteModal, setDeltaAjusteModal, salvando, recalculando, excluindoProduto, modalExclusaoProduto, setModalExclusaoProduto, modalCompraAberto, setModalCompraAberto, compraFornecedor, setCompraFornecedor, compraFormaPgto, setCompraFormaPgto, compraVencimento, setCompraVencimento, compraObs, setCompraObs, compraProdId, compraQtd, setCompraQtd, handleCompraQtdChange, compraCustoUnit, setCompraCustoUnit, compraUsarConversao, setCompraUsarConversao, compraFatorRendimento, handleCompraFatorRendimentoChange, compraRendimentoTotal, handleCompraRendimentoTotalChange, compraItens, setCompraItens, itensPendentesNf, historicoFornecedoresCompra, handleAplicarDocumentoCompra, handleSelecionarProdutoPendenteNf, handleVincularItemPendenteNf, handleRemoverItemPendenteNf, salvandoCompra, nfArquivo, setNfArquivo, analisandoNf, confirmarSemNf, setConfirmarSemNf, scannerAberto, cameraModo, scannerMsg, modalHistoricoCompras, setModalHistoricoCompras, modoVisualizacao, setModoVisualizacao, filtroHistNf, setFiltroHistNf, compraExpandidaId, setCompraExpandidaId, anexandoParaId, setAnexandoParaId, enviandoNfTardia, videoRef, fallbackFotoRef, inputNfTardiaRef, comprasSemNf, historicoComprasAgrupado, listaHistoricoExibida, categoriasExistentes, resumoEstoque, diasParaValidade, contagemFiltros, filtradosOrdenados, lucroUnitPreview, margemPreviewNum, compraIsPrazo, custoNum, handleCustoChange, handleVendaChange, handleMargemChange, aplicarMargemRapida, abrirModalNovoProduto, abrirModalGestaoProduto, handleAlternarAtivoProduto, handleSolicitarExclusaoProduto, handleConfirmarExclusaoProduto, handleSalvar, handleAplicarAjusteSaldoModal, handleRecalcularValores, fecharScannerCamera, handleSelecionarArquivoNf, abrirCameraParaFoto, capturarFotoDaCamera, abrirScannerQrOuBarras, handleAnexarNfTardiaChange, abrirModalCompra, handleSelecionarProdCompra, handleAdicionarItemCompra, executarEnvioCompra, carregarProdutoNoModal, handleConfirmarCompra, totalCompraModal, novoSaldoPreview
  };
}
export type EstoqueState = ReturnType<typeof useEstoque>;
