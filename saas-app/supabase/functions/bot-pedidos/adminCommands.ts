import { corsHeaders, type BotRuntimeContext, type BotSessionState, type UsuarioSistema } from './types.ts';
import { moeda as fmtMoeda } from './webhookParsers.ts';

export async function tratarComandosAdminESistema(
  ctx: BotRuntimeContext,
  usuarioSistema: UsuarioSistema,
  salvarEstado: (st: BotSessionState | null) => Promise<void>
): Promise<Response | null> {
  const { admin, empresaId, entrada, empresa, catalogo, state, responder } = ctx;
  const texto = entrada.texto;
  const upper = texto.toUpperCase();
  const ehComandoCardapio = texto === '/cardapio' || upper === 'CARDAPIO' || upper === 'CARDÁPIO';

  if (usuarioSistema && !ehComandoCardapio) {
      if (state) void salvarEstado(null);
      const perfilUsr = String(usuarioSistema.perfil || 'VENDEDOR').toUpperCase();
      const ehDono = perfilUsr === 'DONO' || perfilUsr === 'ADMIN';
      const ehGerente = perfilUsr === 'GERENTE' || perfilUsr === 'GERENCIAL';
      const hojeYmd = new Date().toISOString().slice(0, 10);

      if ((texto === '/vendas' || texto === '/caixa' || texto === '/resumo') && (ehDono || ehGerente)) {
        const [{ data: vendasHoje }, { data: fluxoHoje }] = await Promise.all([
          admin.from('vendas').select('total').eq('empresa_id', empresaId).gte('data_hora', `${hojeYmd}T00:00:00`),
          admin.from('fluxo_caixa').select('tipo,valor').eq('empresa_id', empresaId).gte('data_hora', `${hojeYmd}T00:00:00`)
        ]);
        const totalVendas = (vendasHoje || []).reduce((acc: number, v: { total?: number }) => acc + (Number(v.total) || 0), 0);
        const entradas = (fluxoHoje || [])
          .filter((f: { tipo?: string }) => String(f.tipo || '').toUpperCase() === 'ENTRADA')
          .reduce((acc: number, f: { valor?: number }) => acc + (Number(f.valor) || 0), 0);
        const saidas = (fluxoHoje || [])
          .filter((f: { tipo?: string }) => String(f.tipo || '').toUpperCase() === 'SAIDA')
          .reduce((acc: number, f: { valor?: number }) => acc + (Number(f.valor) || 0), 0);
        await responder(
          `💰 *Resumo Financeiro Hoje — ${empresa.nome}*\n` +
            `👤 ${usuarioSistema.nome} (${perfilUsr})\n\n` +
            `• Vendas Hoje (${(vendasHoje || []).length}): *${fmtMoeda(totalVendas)}*\n` +
            `• Entradas Caixa: *${fmtMoeda(entradas)}*\n` +
            `• Saídas Caixa: *${fmtMoeda(saidas)}*\n` +
            `• Saldo do Dia: *${fmtMoeda(entradas - saidas)}*`
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (texto === '/estoque') {
        const baixos = catalogo.filter((p) => Number(p.estoque_atual) <= 5).slice(0, 15);
        const linhas = baixos.length
          ? baixos.map((p) => `• ${p.nome}: *${p.estoque_atual} un*`).join('\n')
          : '✅ Nenhum produto com estoque crítico (<= 5 un).';
        await responder(`📦 *Estoque Crítico — ${empresa.nome}*\n\n${linhas}`);
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const [{ data: cmdsAbertas }, { data: delivPend }] = await Promise.all([
        admin.from('comandas').select('id,cliente,total').eq('empresa_id', empresaId).eq('status', 'ABERTA'),
        admin.from('delivery').select('id,cliente,status,total').eq('empresa_id', empresaId).in('status', ['PENDENTE', 'PREPARANDO', 'EM_ROTA'])
      ]);

      if (texto === '/comandas') {
        const lista = (cmdsAbertas || []).slice(0, 15).map((c: { cliente?: string; total?: number }) =>
          `• ${c.cliente || 'Balcão'} — *${fmtMoeda(Number(c.total) || 0)}*`
        );
        await responder(
          `🍺 *Comandas Abertas (${(cmdsAbertas || []).length}) — ${empresa.nome}*\n\n` +
            (lista.length ? lista.join('\n') : 'Nenhuma comanda aberta no momento.')
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (texto === '/delivery') {
        const lista = (delivPend || []).slice(0, 15).map((d: { cliente?: string; status?: string; total?: number }) =>
          `• ${d.cliente || 'Cliente'} [${d.status}] — *${fmtMoeda(Number(d.total) || 0)}*`
        );
        await responder(
          `🛵 *Deliveries Ativos (${(delivPend || []).length}) — ${empresa.nome}*\n\n` +
            (lista.length ? lista.join('\n') : 'Nenhum delivery pendente no momento.')
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const criticos = catalogo.filter((p) => Number(p.estoque_atual) <= 5).length;
      const proxVal = catalogo.filter((p) => {
        if (!p.data_validade) return false;
        const ms = new Date(`${p.data_validade}T12:00:00`).getTime();
        return !Number.isNaN(ms) && Math.ceil((ms - Date.now()) / 86400000) <= 15;
      }).length;

      const comandosPerfil = ehDono
        ? '*/vendas* • */caixa* • */comandas* • */delivery* • */estoque*'
        : ehGerente
        ? '*/vendas* • */comandas* • */delivery* • */estoque*'
        : '*/comandas* • */delivery* • */estoque*';

      await responder(
        `${ehDono ? '👑' : ehGerente ? '🛡️' : '🧑‍💼'} *Painel da Empresa — ${empresa.nome}*\n` +
          `👤 *Usuário:* ${usuarioSistema.nome} (*${perfilUsr}*)\n\n` +
          `➡️ 🍺 *Comandas Abertas:* ${(cmdsAbertas || []).length}\n` +
          `➡️ 🛵 *Deliveries Ativos:* ${(delivPend || []).length}\n` +
          `➡️ 🚨 *Produtos Estoque Baixo:* ${criticos}\n` +
          (proxVal > 0 ? `➡️ ⏳ *Validade Próxima (<=15d):* ${proxVal}\n` : '') +
          `\n📌 *Comandos do seu perfil:* ${comandosPerfil}\n` +
          `_Para testar o fluxo de cliente, digite /cardapio._`
      );
      return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  return null;
}
