import { corsHeaders, type BotRuntimeContext, type BotSessionState, type CartItemBot, type UsuarioSistema } from './types.ts';
import { moeda, telefonesBrEquivalentes } from './webhookParsers.ts';
import { dispararSyncPlanilhaBot, enviarRespostaTelegram } from './messagingClient.ts';

export async function processarFluxoPedidoBot(
  ctx: BotRuntimeContext,
  usuarioSistema: UsuarioSistema | null,
  salvarEstado: (st: BotSessionState | null) => Promise<void>
): Promise<Response> {
  const { admin, empresaId, canal, entrada, empresa, cfgMap, catalogo, taxaDeliveryPadrao, responder, responderLogo } = ctx;
  let state = ctx.state;
  const texto = entrada.texto;
  const upper = texto.toUpperCase();
  const numRemetente = entrada.telefone.replace(/\D/g, '');
  const ehComandoCardapio = texto === '/cardapio' || upper === 'CARDAPIO' || upper === 'CARDÁPIO';
  const textoNorm = texto.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const montarCardapio = () => {
      if (catalogo.length === 0) return 'Nenhum produto cadastrado no momento.';
      const promosValidade = catalogo.filter((p) => {
        if (!p.data_validade) return false;
        const ms = new Date(`${p.data_validade}T12:00:00`).getTime();
        if (Number.isNaN(ms)) return false;
        return Math.ceil((ms - Date.now()) / 86400000) <= 15;
      });
      const promoSec =
        promosValidade.length > 0
          ? `🔥 *Promoções & Combos do Dia (Oferta Especial):*\n` +
            promosValidade
              .slice(0, 4)
              .map((p) => {
                const idxReal = catalogo.findIndex((c) => c.id === p.id) + 1;
                return `➡️ *${idxReal}.* ${p.nome} — ${moeda(p.preco_venda)} *(Leve 2+ e aproveite!)*`;
              })
              .join('\n') +
            `\n\n`
          : '';

      const lista = catalogo
        .slice(0, 25)
        .map((p, idx) => `➡️ *${idx + 1}.* ${p.nome} — ${moeda(p.preco_venda)}`)
        .join('\n');
      const taxaLinha =
        taxaDeliveryPadrao > 0
          ? `🛵 *Taxa de Entrega:* ${moeda(taxaDeliveryPadrao)}\n\n`
          : '';
      return (
        `${promoSec}🛒 *Cardápio — ${empresa.nome}*\n${taxaLinha}${lista}\n\n` +
        `Digite o *número* ou *nome* do produto (ex.: \`1\`, \`1x2\` ou \`2 heineken\`).\n` +
        `Comandos: *CARRINHO* | *REMOVER 1* | *LIMPAR* | *FINALIZAR* | *ATENDENTE*`
      );
    };

    const formatarItensComSetas = (itens: CartItemBot[]) =>
      itens
        .map((i, idx) => `➡️ *${idx + 1}.* ${i.quantidade}x ${i.produto_nome} — ${moeda(i.subtotal)}`)
        .join('\n');

    const montarResumoPedidoTexto = (st: BotSessionState, linhaPgto: string) => {
      const subtotal = st.itens.reduce((acc, i) => acc + i.subtotal, 0);
      const total = subtotal + taxaDeliveryPadrao;
      return (
        `📋 *Resumo do Pedido*\n\n` +
        `👤 *Cliente:* ${st.cliente || entrada.nome}\n` +
        `📞 *Telefone:* ${st.telefone || 'Não informado'}\n` +
        `📍 *Endereço:* ${st.endereco || '-'}\n` +
        (st.localizacaoLink ? `🗺️ *Localização:* ${st.localizacaoLink}\n` : '') +
        `💳 *Pagamento:* ${linhaPgto}\n\n` +
        `🛍️ *Itens:*\n${formatarItensComSetas(st.itens)}\n\n` +
        `Subtotal: *${moeda(subtotal)}*\n` +
        `Taxa Entrega: *${moeda(taxaDeliveryPadrao)}*\n` +
        `💰 *Total: ${moeda(total)}*\n\n` +
        `Digite:\n` +
        `➡️ *1* para *CONFIRMAR*\n` +
        `➡️ *2* para *ALTERAR* itens/dados\n` +
        `➡️ *3* para *CANCELAR*`
      );
    };

    const montarExtratoPadraoCupom = (params: {
      pedidoNum: string;
      cliente: string;
      telefone: string;
      endereco: string;
      itens: CartItemBot[];
      subtotal: number;
      taxaEntrega: number;
      total: number;
      formaPagamento: string;
    }) => {
      const agoraFmt = new Date().toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      const sep = '------------------------------------------';
      const cab = [
        `*${empresa.nome}*`,
        empresa.telefone ? `Tel: ${empresa.telefone}` : '',
        empresa.cidade ? `End: ${empresa.cidade}` : '',
        empresa.cnpj ? `CNPJ: ${empresa.cnpj}` : ''
      ]
        .filter(Boolean)
        .join('\n');
      const itensLinhas = params.itens
        .map((it) => `${it.quantidade}x ${it.produto_nome} - ${moeda(it.subtotal)}`)
        .join('\n');
      return [
        cab,
        sep,
        `*PEDIDO DELIVERY #${params.pedidoNum}*`,
        agoraFmt,
        sep,
        `Cliente: ${params.cliente}`,
        params.telefone ? `Tel: ${params.telefone}` : '',
        params.endereco ? `End: ${params.endereco}` : '',
        sep,
        itensLinhas,
        sep,
        `Subtotal: ${moeda(params.subtotal)}`,
        `Taxa Entrega: ${moeda(params.taxaEntrega)}`,
        `*TOTAL: ${moeda(params.total)}*`,
        `Pagamento: ${params.formaPagamento}`,
        sep,
        'Sistema desenvolvido por MeninoKaro Tecnologia'
      ]
        .filter(Boolean)
        .join('\n');
    };

    const buscarClienteCadastrado = async () => {
      const { data: cliRows } = await admin
        .from('clientes')
        .select('id,nome,telefone,endereco,observacoes')
        .eq('empresa_id', empresaId);
      const lista = (cliRows || []) as Array<{
        id: string;
        nome?: string;
        telefone?: string;
        endereco?: string;
        observacoes?: string;
      }>;
      if (canal === 'telegram') {
        const porTg = lista.find((c) => String(c.observacoes || '').includes(`[TG:${entrada.chatId}]`));
        if (porTg) return porTg;
      }
      if (numRemetente.length >= 8) {
        const porTel = lista.find((c) => telefonesBrEquivalentes(numRemetente, String(c.telefone || '')));
        if (porTel) return porTel;
      }
      return undefined;
    };

    const salvarOuAtualizarClienteProgressivo = async (dados: {
      clienteId?: string;
      nome?: string;
      telefone?: string;
      endereco?: string;
    }): Promise<string | undefined> => {
      const nomeLimpo = String(dados.nome || '').trim();
      if (!nomeLimpo) return dados.clienteId;
      let idAtual = dados.clienteId;
      if (!idAtual) {
        const existente = await buscarClienteCadastrado();
        if (existente?.id) idAtual = existente.id;
      }
      const tagOrigem = canal === 'telegram' ? `Cadastro automático (BOT TG) [TG:${entrada.chatId}]` : 'Cadastro automático (BOT ZAP)';
      if (idAtual) {
        await admin
          .from('clientes')
          .update({
            nome: nomeLimpo,
            ...(dados.telefone ? { telefone: dados.telefone } : {}),
            ...(dados.endereco ? { endereco: dados.endereco } : {}),
            observacoes: tagOrigem
          })
          .eq('id', idAtual)
          .eq('empresa_id', empresaId);
        return idAtual;
      }
      const { data: todosCli } = await admin.from('clientes').select('id').eq('empresa_id', empresaId);
      let maxCli = 0;
      for (const r of (todosCli || []) as Array<{ id?: string }>) {
        const m = String(r.id || '').trim().match(/^CLI-0*(\d+)$/i);
        if (m) maxCli = Math.max(maxCli, parseInt(m[1], 10));
      }
      const novoCliId = `CLI-${String(maxCli + 1).padStart(4, '0')}`;
      await admin.from('clientes').insert({
        id: novoCliId,
        empresa_id: empresaId,
        nome: nomeLimpo,
        telefone: dados.telefone || '',
        endereco: dados.endereco || '',
        limite_fiado: 0,
        observacoes: tagOrigem
      });
      return novoCliId;
    };

    if (upper === 'CANCELAR' || upper === 'SAIR' || texto === '/cancelar') {
      await salvarEstado(null);
      await responder('❌ Atendimento cancelado. Quando quiser pedir, basta mandar um Oi!');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Transbordo Humano: Atendente digitou "finalizar contato" pelo WhatsApp (fromMe)
    if (entrada.fromMe && texto.toLowerCase().includes('finalizar contato')) {
      await salvarEstado(null);
      await responder(
        `✅ *Atendimento finalizado!* Quando precisar fazer um novo pedido, basta mandar um *OI*.\n\n` +
          `⭐ De *1 a 5*, qual nota você dá para nosso atendimento? (Ex.: *5 Gostei muito do serviço*)`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Se o atendimento humano estiver ativo, o robô fica em silêncio até "finalizar contato"
    if (state?.atendimentoHumano && !usuarioSistema) {
      if (texto.toLowerCase().includes('finalizar contato')) {
        await salvarEstado(null);
        await responder(
          `✅ *Atendimento finalizado!* Quando precisar fazer um novo pedido, digite *OI*.\n\n` +
            `⭐ De *1 a 5*, qual nota você dá para nosso atendimento?`
        );
      }
      return new Response(JSON.stringify({ ok: true, human_handoff: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Cliente solicitando atendente humano em qualquer etapa da conversa
    if (
      !usuarioSistema &&
      /(falar com atendente|chamar atendente|atendimento humano|\batendente\b|\bhumano\b|\bsuporte\b)/i.test(texto)
    ) {
      const novoHumano: BotSessionState = {
        ...(state || { etapa: 'ITENS', itens: [], telefone: entrada.telefone }),
        atendimentoHumano: true,
        updatedAt: Date.now()
      };
      await salvarEstado(novoHumano);
      await responder(
        `👨‍💼 *Transferindo para um atendente humano...*\n` +
          `Aguarde um momento que nossa equipe já vai responder por aqui!\n` +
          `_(O robô ficará pausado até o atendente digitar *finalizar contato*.)_`
      );
      if (empresa.telegram_bot_token && empresa.telegram_chat_id) {
        void enviarRespostaTelegram(
          String(empresa.telegram_bot_token),
          String(empresa.telegram_chat_id),
          `🔔 *Cliente solicitou Atendente Humano (${canal.toUpperCase()})*\nCliente: *${entrada.nome}* (${entrada.telefone || entrada.chatId})\nMsg: ${texto}`
        );
      }
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Avaliação rápida pós-entrega (1 a 5 com comentário opcional, sem sessão ativa) -> registra por cliente
    const matchAv = !state ? texto.match(/^([1-5])(?:\s*[-–:]?\s*(.+))?$/s) : null;
    if (matchAv) {
      const notaNum = Number(matchAv[1]);
      const comentarioAv = (matchAv[2] || '').trim();
      const cliAv = await buscarClienteCadastrado();
      const chaveAv = `AVALIACOES_ATENDIMENTO_${empresaId.toUpperCase()}`;
      const rawAv = cfgMap.get(chaveAv);
      let listaAv: Array<Record<string, unknown>> = [];
      try {
        if (rawAv) listaAv = JSON.parse(rawAv) as Array<Record<string, unknown>>;
      } catch {
        listaAv = [];
      }
      if (!Array.isArray(listaAv)) listaAv = [];
      listaAv.push({
        id: `AV-${Date.now().toString(36).toUpperCase()}`,
        cliente_id: cliAv?.id || '',
        cliente_nome: cliAv?.nome || entrada.nome || 'Cliente',
        telefone: cliAv?.telefone || entrada.telefone || '',
        nota: notaNum,
        comentario: comentarioAv || undefined,
        canal: canal.toUpperCase(),
        data_hora: new Date().toISOString()
      });
      await admin.from('config').upsert(
        { chave: chaveAv, valor: JSON.stringify(listaAv.slice(-500)), updated_at: new Date().toISOString() },
        { onConflict: 'chave' }
      );
      await responder(
        `⭐ Muito obrigado pela sua nota *${notaNum}/5*` +
          (comentarioAv ? ` e pelo seu comentário ("_${comentarioAv}_")` : '') +
          `! Sua opinião ajuda a melhorar ainda mais nosso atendimento.`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (!state || texto === '/start' || upper === 'OI' || upper === 'OLÁ' || upper === 'OLA' || upper === 'MENU' || ehComandoCardapio) {
      const cliPre = await buscarClienteCadastrado();
      const novoEstado: BotSessionState = {
        etapa: 'ITENS',
        itens: [],
        clienteId: cliPre?.id,
        cliente: cliPre?.nome,
        telefone: cliPre?.telefone || entrada.telefone,
        endereco: cliPre?.endereco,
        updatedAt: Date.now()
      };
      await salvarEstado(novoEstado);
      await responderLogo();
      await responder(`Olá, ${cliPre?.nome || entrada.nome}! Bem-vindo(a) ao atendimento automático.\n\n${montarCardapio()}`);
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'ITENS') {
      if (upper === 'CARRINHO' || upper === 'VER CARRINHO') {
        if (state.itens.length === 0) {
          await responder('🛍️ Seu carrinho está vazio.\n\n' + montarCardapio());
        } else {
          const total = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
          await responder(
            `🛍️ *Seu Carrinho Atual:*\n\n${formatarItensComSetas(state.itens)}\n\n` +
              `💰 *Subtotal: ${moeda(total)}*\n\n` +
              `Digite *REMOVER <nº>* para tirar um item, *LIMPAR*, mais itens ou *FINALIZAR*.`
          );
        }
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (upper === 'LIMPAR') {
        state.itens = [];
        await salvarEstado(state);
        await responder('🗑️ Carrinho esvaziado!\n\n' + montarCardapio());
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const remMatch = upper.match(/^REMOVER\s+(\d+)$/);
      if (remMatch) {
        const remIdx = Number(remMatch[1]) - 1;
        if (remIdx < 0 || remIdx >= state.itens.length) {
          await responder('Item não encontrado no carrinho. Digite *CARRINHO* para conferir a numeração.');
        } else {
          const [removido] = state.itens.splice(remIdx, 1);
          await salvarEstado(state);
          const total = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
          await responder(
            `🗑️ Removido: *${removido.produto_nome}*\n` +
              `Subtotal atual: *${moeda(total)}*\n\n` +
              `Digite mais itens, *CARRINHO* ou *FINALIZAR*.`
          );
        }
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (upper === 'FINALIZAR' || upper === 'PRONTO' || upper === 'CONCLUIR') {
        if (state.itens.length === 0) {
          await responder('Seu carrinho ainda está vazio. Escolha pelo menos 1 item:\n\n' + montarCardapio());
          return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
        if (state.cliente && state.endereco) {
          state.etapa = 'CONFIRMAR_CADASTRO';
          await salvarEstado(state);
          await responder(
            `👋 *Encontrei seu cadastro no sistema!*\n\n` +
              `👤 *Nome:* ${state.cliente}\n` +
              `📞 *Telefone:* ${state.telefone || 'Não informado'}\n` +
              `📍 *Endereço:* ${state.endereco}\n\n` +
              `Deseja usar estes dados cadastrados?\n` +
              `➡️ *1* - Sim, usar estes dados\n` +
              `➡️ *2* - Atualizar nome/endereço`
          );
          return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
        state.etapa = 'NOME';
        await salvarEstado(state);
        await responder(`Perfeito! Qual é o *seu nome completo* para o pedido? (Ou digite *1* para usar "${entrada.nome}")`);
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const partes = texto
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const adicionados: string[] = [];
      for (const parte of partes) {
        const norm = parte.replace(/\s+/g, '');
        const matchNum = norm.match(/^(\d+)(?:[xX*](\d+))?$/);
        let prod: (typeof catalogo)[number] | undefined;
        let qtd = 1;

        if (matchNum) {
          const idx = Number(matchNum[1]) - 1;
          qtd = Math.max(1, Number(matchNum[2] || 1));
          prod = catalogo[idx];
          if (!prod) {
            await responder(`Produto nº ${matchNum[1]} não encontrado no cardápio. Confira os números acima.`);
            return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }
        } else {
          // Entendimento de texto livre (ex.: "quero 2 heineken")
          const textoLimpo = parte
            .replace(/\b(quero|me ve|manda|adiciona|coloca|por favor|de|uma|um)\b/gi, ' ')
            .trim();
          const qtdMatch = textoLimpo.match(/^(\d+)\s*[xX*]?\s+(.+)$/);
          const termo = (qtdMatch ? qtdMatch[2] : textoLimpo).trim().toLowerCase();
          qtd = qtdMatch ? Math.max(1, Number(qtdMatch[1])) : 1;
          prod = catalogo.find((p) => p.nome.toLowerCase().includes(termo));
          if (!prod) {
            await responder('Não encontrei esse item. Digite o número do cardápio (ex.: `1` ou `1x2`) ou *FINALIZAR*.');
            return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }
        }

        const existente = state.itens.find((i) => i.produto_id === prod!.id);
        const jaNoCarrinho = existente ? existente.quantidade : 0;
        const estoqueReal = Math.max(0, Math.floor(Number(prod.estoque_atual) || 0));
        const restanteDisponivel = Math.max(0, estoqueReal - jaNoCarrinho);

        if (qtd > restanteDisponivel) {
          if (restanteDisponivel <= 0) {
            await responder(
              `⚠️ Você já adicionou todo o estoque disponível de *${prod.nome}* (*${estoqueReal} un*).\n\nDigite outro item ou *FINALIZAR*.`
            );
            return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }
          state.etapa = 'CONFIRMAR_QTD_ESTOQUE';
          state.ajusteEstoquePendente = {
            produto_id: prod.id,
            produto_nome: prod.nome,
            preco_unitario: Number(prod.preco_venda),
            quantidade_disponivel: restanteDisponivel
          };
          await salvarEstado(state);
          await responder(
            `⚠️ Temos apenas *${estoqueReal} unidade(s)* de *${prod.nome}* em estoque` +
              (jaNoCarrinho > 0 ? ` (você já tem ${jaNoCarrinho} no carrinho, restam *${restanteDisponivel}*).` : `.`) +
              `\n\nDeseja adicionar *${restanteDisponivel}x ${prod.nome}*?\nResponda *SIM* ou *NÃO*.`
          );
          return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }

        if (existente) {
          existente.quantidade += qtd;
          existente.subtotal = existente.quantidade * existente.preco_unitario;
        } else {
          state.itens.push({
            produto_id: prod.id,
            produto_nome: prod.nome,
            quantidade: qtd,
            preco_unitario: Number(prod.preco_venda),
            subtotal: qtd * Number(prod.preco_venda)
          });
        }
        adicionados.push(`➡️ *${qtd}x ${prod.nome}* (${moeda(qtd * Number(prod.preco_venda))})`);
      }

      await salvarEstado(state);
      const totalParcial = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
      await responder(
        `✅ *Itens adicionados:*\n${adicionados.join('\n')}\n\n` +
          `💰 Subtotal atual: *${moeda(totalParcial)}*\n\n` +
          `Digite outro item, *CARRINHO*, *REMOVER <nº>* ou *FINALIZAR*.`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'CONFIRMAR_QTD_ESTOQUE' && state.ajusteEstoquePendente) {
      const pend = state.ajusteEstoquePendente;
      const aceitou = /^(sim|s|quero|pode|ok|1|confirmo)$/i.test(textoNorm);
      const recusou = /^(nao|não|n|2|cancelar)$/i.test(textoNorm);

      if (!aceitou && !recusou) {
        await responder(`Responda *SIM* para adicionar *${pend.quantidade_disponivel}x ${pend.produto_nome}* ou *NÃO* para escolher outro item.`);
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      state.etapa = 'ITENS';
      state.ajusteEstoquePendente = undefined;

      if (aceitou) {
        const existente = state.itens.find((i) => i.produto_id === pend.produto_id);
        if (existente) {
          existente.quantidade += pend.quantidade_disponivel;
          existente.subtotal = existente.quantidade * existente.preco_unitario;
        } else {
          state.itens.push({
            produto_id: pend.produto_id,
            produto_nome: pend.produto_nome,
            quantidade: pend.quantidade_disponivel,
            preco_unitario: pend.preco_unitario,
            subtotal: pend.quantidade_disponivel * pend.preco_unitario
          });
        }
        await salvarEstado(state);
        const totalParcial = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
        await responder(
          `✅ Adicionado: *${pend.quantidade_disponivel}x ${pend.produto_nome}* (${moeda(pend.quantidade_disponivel * pend.preco_unitario)})\n\n` +
            `💰 Subtotal atual: *${moeda(totalParcial)}*\n\n` +
            `Digite outro item, *CARRINHO*, *REMOVER <nº>* ou *FINALIZAR*.`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      await salvarEstado(state);
      await responder('Tudo bem! Item não adicionado. Digite outro item do cardápio ou *FINALIZAR*.');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'NOME') {
      const nomeEscolhido = texto === '1' ? entrada.nome : texto;
      state.cliente = nomeEscolhido;

      // Busca automática de cliente cadastrado no sistema (por nome ou telefone)
      const { data: cliEncontrados } = await admin
        .from('clientes')
        .select('nome,telefone,endereco')
        .eq('empresa_id', empresaId)
        .ilike('nome', `%${nomeEscolhido}%`)
        .limit(1);
      const cli = (cliEncontrados && cliEncontrados[0]) as
        | { nome?: string; telefone?: string; endereco?: string }
        | undefined;

      if (cli && cli.endereco) {
        state.cliente = cli.nome || nomeEscolhido;
        if (cli.telefone && !state.telefone) state.telefone = cli.telefone;
        state.endereco = cli.endereco;
        state.etapa = 'CONFIRMAR_CADASTRO';
        await salvarEstado(state);
        await responder(
          `👋 *Encontrei seu cadastro no sistema!*\n\n` +
            `👤 *Nome:* ${state.cliente}\n` +
            `📞 *Telefone:* ${state.telefone || 'Não informado'}\n` +
            `📍 *Endereço:* ${state.endereco}\n\n` +
            `Deseja entregar neste endereço?\n` +
            `➡️ *1* - Sim, usar este endereço\n` +
            `➡️ *2* - Informar outro endereço`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      state.clienteId = await salvarOuAtualizarClienteProgressivo({
        clienteId: state.clienteId,
        nome: state.cliente,
        telefone: state.telefone
      });
      state.etapa = 'ENDERECO';
      await salvarEstado(state);
      await responder(
        `Obrigado, *${state.cliente}*!\n` +
          `Agora informe o *endereço completo para entrega* (Rua, número, bairro) e, se puder, envie também a *localização (pin do mapa)* para o motoboy:`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'CONFIRMAR_CADASTRO') {
      if (texto === '1' || upper === 'SIM') {
        state.etapa = 'PAGAMENTO';
        await salvarEstado(state);
        await responder(
          `Perfeito, endereço confirmado!\nQual será a *forma de pagamento*?\n\n` +
            `➡️ *1* - PIX\n➡️ *2* - Dinheiro\n➡️ *3* - Cartão Débito\n➡️ *4* - Cartão Crédito`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      state.etapa = 'ENDERECO';
      await salvarEstado(state);
      await responder(`Sem problemas! Informe o *novo endereço completo para entrega*:`);
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'ENDERECO') {
      if (entrada.localizacaoLink) {
        state.localizacaoLink = entrada.localizacaoLink;
        if (!state.endereco) state.endereco = `Localização: ${entrada.localizacaoLink}`;
      } else {
        state.endereco = texto;
      }
      state.clienteId = await salvarOuAtualizarClienteProgressivo({
        clienteId: state.clienteId,
        nome: state.cliente || entrada.nome,
        telefone: state.telefone,
        endereco: state.endereco
      });
      state.etapa = 'PAGAMENTO';
      await salvarEstado(state);
      await responder(
        `Endereço anotado!\nQual será a *forma de pagamento*?\n\n` +
          `➡️ *1* - PIX\n➡️ *2* - Dinheiro\n➡️ *3* - Cartão Débito\n➡️ *4* - Cartão Crédito`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'PAGAMENTO') {
      const mapaPgto: Record<string, string> = {
        '1': 'PIX',
        PIX: 'PIX',
        '2': 'Dinheiro',
        DINHEIRO: 'Dinheiro',
        '3': 'Cartão Débito',
        '4': 'Cartão Crédito'
      };
      const forma = mapaPgto[upper] || mapaPgto[texto] || '';
      if (!forma) {
        await responder('Escolha uma opção válida:\n➡️ *1* - PIX\n➡️ *2* - Dinheiro\n➡️ *3* - Cartão Débito\n➡️ *4* - Cartão Crédito');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      state.forma_pagamento = forma;
      if (forma === 'Dinheiro') {
        state.etapa = 'TROCO';
        await salvarEstado(state);
        await responder('Precisa de troco? Se sim, informe para quanto (ex.: `Troco para R$ 100`), ou digite *Não*.');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      state.etapa = 'OBS';
      await salvarEstado(state);
      await responder('📝 Alguma *observação* para o pedido? (Ex.: ponto de referência, sem gelo, interfone)\nDigite a observação ou envie *Não*.');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'TROCO') {
      state.observacoes = upper === 'NAO' || upper === 'NÃO' ? 'Sem troco' : texto;
      state.etapa = 'OBS';
      await salvarEstado(state);
      await responder('📝 Alguma *observação* para o pedido? (Ex.: ponto de referência, sem gelo, interfone)\nDigite a observação ou envie *Não*.');
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'OBS') {
      const obsCli = upper === 'NAO' || upper === 'NÃO' || upper === 'N' ? '' : texto.trim();
      state.observacoes = [state.observacoes, obsCli].filter(Boolean).join(' | ');
      state.etapa = 'CONFIRMAR';
      await salvarEstado(state);
      const pgtoLabel =
        state.forma_pagamento === 'Dinheiro' && state.observacoes
          ? `Dinheiro (${state.observacoes})`
          : state.forma_pagamento || 'Dinheiro';
      await responder(montarResumoPedidoTexto(state, pgtoLabel));
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (state.etapa === 'CONFIRMAR') {
      if (texto === '2' || upper === 'ALTERAR') {
        state.etapa = 'ITENS';
        await salvarEstado(state);
        await responder(
          `✏️ *Modo de Alteração*\n\n🛍️ *Itens atuais:*\n${formatarItensComSetas(state.itens)}\n\n` +
            `Digite *REMOVER <nº>*, adicione novos itens ou digite *FINALIZAR* quando estiver tudo certo.`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (texto === '3') {
        await salvarEstado(null);
        await responder('❌ Pedido cancelado. Mande um Oi quando quiser recomeçar!');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      if (texto !== '1' && upper !== 'CONFIRMAR' && upper !== 'SIM') {
        await responder('Digite *1* para CONFIRMAR, *2* para ALTERAR ou *3* para CANCELAR.');
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      // Limpa o estado ANTES de gravar para impedir duplicidade caso o cliente mande "1" duas vezes
      await salvarEstado(null);

      const valorProdutos = state.itens.reduce((acc, i) => acc + i.subtotal, 0);
      const taxaEntrega = taxaDeliveryPadrao;
      const totalFinal = Number((valorProdutos + taxaEntrega).toFixed(2));
      const { data: ultimosPed } = await admin
        .from('delivery')
        .select('id,pedido')
        .eq('empresa_id', empresaId);
      let maiorNum = 0;
      let maiorDelId = 0;
      for (const r of (ultimosPed || []) as Array<{ id?: string; pedido?: string }>) {
        const m = String(r.pedido || '').trim().match(/^(\d+)/);
        if (m) maiorNum = Math.max(maiorNum, Number(m[1]) || 0);
        const mid = String(r.id || '').trim().match(/^DEL-0*(\d+)$/i);
        if (mid) maiorDelId = Math.max(maiorDelId, Number(mid[1]) || 0);
      }
      const tagBot = canal === 'telegram' ? 'BOT TG' : 'BOT ZAP';
      const numPedido = `${maiorNum + 1} (${tagBot})`;
      const deliveryId = `DEL-${String(maiorDelId + 1).padStart(4, '0')}`;
      const agoraIso = new Date().toISOString();
      const obsCombinada = [
        state.observacoes ? String(state.observacoes).trim() : '',
        state.localizacaoLink ? `Mapa: ${state.localizacaoLink}` : ''
      ]
        .filter(Boolean)
        .join(' | ');

      const { error: delErr } = await admin.from('delivery').insert({
        id: deliveryId,
        empresa_id: empresaId,
        pedido: numPedido,
        cliente: state.cliente || entrada.nome,
        telefone: state.telefone || '',
        endereco: state.endereco || '',
        status: 'PENDENTE',
        valor_produtos: valorProdutos,
        taxa_entrega: taxaEntrega,
        total: totalFinal,
        forma_pagamento: state.forma_pagamento || 'Dinheiro',
        entregador: '',
        observacoes: obsCombinada,
        data_hora: agoraIso
      });
      if (delErr) {
        await responder(`❌ Não foi possível registrar o pedido no sistema: ${delErr.message}`);
        return new Response(JSON.stringify({ ok: false, msg: delErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // Salva canal e chatId de origem para notificações de EM_ROTA e ENTREGUE
      await admin.from('config').upsert(
        {
          chave: `DELIVERY_ORIGEM_${deliveryId}`,
          valor: JSON.stringify({ canal, chatId: entrada.chatId }),
          updated_at: agoraIso
        },
        { onConflict: 'chave' }
      );

      // Garante cadastro progressivo do cliente atualizado
      await salvarOuAtualizarClienteProgressivo({
        clienteId: state.clienteId,
        nome: state.cliente || entrada.nome,
        telefone: state.telefone || '',
        endereco: state.endereco || ''
      });

      const itensRows = state.itens.map((it, i) => ({
        id: `DIT-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        delivery_id: deliveryId,
        empresa_id: empresaId,
        pedido: numPedido,
        produto_nome: it.produto_nome,
        quantidade: it.quantidade,
        preco_unitario: it.preco_unitario,
        subtotal: it.subtotal,
        hora: agoraIso
      }));
      if (itensRows.length > 0) {
        const { error: itensErr } = await admin.from('delivery_itens').insert(itensRows);
        if (itensErr) {
          await responder(`⚠️ Pedido criado, mas erro ao gravar itens: ${itensErr.message}`);
        }
      }

      if (state.forma_pagamento === 'PIX') {
        const chavePixCfg = `DELIVERY_PIX_COMPROVANTES_${empresaId.toUpperCase()}`;
        const rawPix = cfgMap.get(chavePixCfg);
        let mapaPix: Record<string, Record<string, unknown>> = {};
        try {
          if (rawPix) mapaPix = JSON.parse(rawPix) as Record<string, Record<string, unknown>>;
        } catch {
          mapaPix = {};
        }
        mapaPix[deliveryId] = {
          status: 'AGUARDANDO_COMPROVANTE',
          pedido: numPedido,
          valor: totalFinal,
          canal,
          chatId: entrada.chatId,
          criado_em: agoraIso
        };
        await admin.from('config').upsert(
          { chave: chavePixCfg, valor: JSON.stringify(mapaPix), updated_at: agoraIso },
          { onConflict: 'chave' }
        );
        await salvarEstado({
          etapa: 'COMPROVANTE_PIX',
          itens: [],
          clienteId: state.clienteId,
          cliente: state.cliente || entrada.nome,
          telefone: state.telefone || '',
          endereco: state.endereco || '',
          forma_pagamento: 'PIX',
          aguardandoComprovanteDeliveryId: deliveryId,
          aguardandoComprovantePedidoNum: numPedido,
          updatedAt: Date.now()
        });
        await responder(
          `✅ *Pedido #${numPedido} registrado!*\n\n` +
            `💠 *Dados para Pagamento PIX:*\n` +
            `• Chave PIX: \`${empresa.chave_pix || 'Solicitar ao atendente'}\`\n` +
            `• Favorecido: *${empresa.nome}*\n` +
            `• Valor Exato: *${moeda(totalFinal)}*\n\n` +
            `📎 *Envie agora o comprovante (foto, PDF ou código da transação)* por aqui para o atendente confirmar seu pedido!`
        );
      } else {
        const extrato = montarExtratoPadraoCupom({
          pedidoNum: numPedido,
          cliente: state.cliente || entrada.nome,
          telefone: state.telefone || '',
          endereco: state.endereco || '',
          itens: state.itens,
          subtotal: valorProdutos,
          taxaEntrega,
          total: totalFinal,
          formaPagamento: state.forma_pagamento || 'Dinheiro'
        });
        await responder(extrato);
      }

      // Dispara sincronização da planilha sem atrasar a resposta ao cliente
      const webappUrl =
        cfgMap.get('WEBAPP_URL') ||
        (empresaId === 'EMP-MATRIZ-DEFAULT'
          ? 'https://script.google.com/macros/s/AKfycbzsVlZgA_M9Xqf_VCmA57XHH3iEa_YHOo0-qfSNvl3F5Xrtiuf-9QJ_sm97atoPureH/exec'
          : '');
      if (webappUrl && webappUrl.startsWith('http')) {
        void fetch(webappUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'SYNC_SUPABASE_TO_SHEET',
            empresa_id: empresaId,
            origem: 'BOT_PEDIDOS',
            ts: agoraIso
          })
        }).catch(() => null);
      }

      return new Response(JSON.stringify({ ok: true, delivery_id: deliveryId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (state.etapa === 'COMPROVANTE_PIX' && state.aguardandoComprovanteDeliveryId) {
      const delId = state.aguardandoComprovanteDeliveryId;
      const pedNum = state.aguardandoComprovantePedidoNum || delId;
      const chavePixCfg = `DELIVERY_PIX_COMPROVANTES_${empresaId.toUpperCase()}`;
      const rawPix = cfgMap.get(chavePixCfg);
      let mapaPix: Record<string, Record<string, unknown>> = {};
      try {
        if (rawPix) mapaPix = JSON.parse(rawPix) as Record<string, Record<string, unknown>>;
      } catch {
        mapaPix = {};
      }
      mapaPix[delId] = {
        ...(mapaPix[delId] || {}),
        status: 'PENDENTE_CONFIRMACAO',
        comprovante: entrada.comprovante || texto,
        recebido_em: new Date().toISOString(),
        canal,
        chatId: entrada.chatId
      };
      await admin.from('config').upsert(
        { chave: chavePixCfg, valor: JSON.stringify(mapaPix), updated_at: new Date().toISOString() },
        { onConflict: 'chave' }
      );
      await salvarEstado(null);
      await responder(
        `📎 *Comprovante recebido para o Pedido #${pedNum}!*\n` +
          `Nosso atendente está conferindo o pagamento e você receberá a confirmação + extrato completo em instantes.`
      );
      if (empresa.telegram_bot_token && empresa.telegram_chat_id) {
        void enviarRespostaTelegram(
          String(empresa.telegram_bot_token),
          String(empresa.telegram_chat_id),
          `💠 *Comprovante PIX Recebido!*\nPedido: *#${pedNum}* (${delId})\nCliente: *${state.cliente || entrada.nome}*\nAcesse o módulo *Delivery* para aprovar.`
        );
      }
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
}
