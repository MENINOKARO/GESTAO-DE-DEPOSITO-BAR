import type { Comanda, SessaoAtiva } from '../../types/domain';
import { formatarPadraoEscrita, gerarId } from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';
import { lerSnapshotOfflineCache, salvarSnapshotOfflineCache } from '../offlineSyncService';
import { appendLocalLog, loadLocalDb, saveLocalDb } from './localDbSeed';
import { getTenantSupabaseClient, notificarPlanilhaPosMutacao } from './sharedRepoHelpers';

const MESAS_STORAGE_PREFIX = 'gn360_mesas_';

export function carregarMesasUnidadeLocal(empId: string): string[] {
  try {
    const raw = localStorage.getItem(`${MESAS_STORAGE_PREFIX}${empId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((m) => String(m || '').trim()).filter(Boolean)
      : [];
  } catch (err) {
    registrarErroOperacional('comandasMesaRepo.carregarMesasUnidadeLocal', err, { empresaId: empId }, 'aviso');
    return [];
  }
}

export async function salvarMesasUnidade(
  sessao: SessaoAtiva,
  mesasBrutas: string[]
): Promise<{ ok: boolean; msg: string; mesas: string[] }> {
  const empId = sessao.unidadeAtivaId;
  const unicas = Array.from(
    new Set(
      mesasBrutas
        .map((m) => formatarPadraoEscrita(String(m || '').trim()))
        .filter(Boolean)
    )
  );

  try {
    localStorage.setItem(`${MESAS_STORAGE_PREFIX}${empId}`, JSON.stringify(unicas));
  } catch (err) {
    registrarErroOperacional('comandasMesaRepo.salvarMesasLocal', err, { empresaId: empId }, 'aviso');
  }

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const chave = `MESAS_UNIDADE_${empId.toUpperCase()}`;
    const { error } = await client
      .from('config')
      .upsert({ chave, valor: JSON.stringify(unicas) }, { onConflict: 'chave' });
    if (error) {
      registrarErroOperacional('comandasMesaRepo.salvarMesasUnidade', error, { empresaId: empId });
      return { ok: false, msg: error.message, mesas: unicas };
    }
  }

  return {
    ok: true,
    msg: `${unicas.length} mesa(s) configurada(s) para esta unidade!`,
    mesas: unicas
  };
}

/**
 * Altera exclusivamente a localização (mesa) de uma comanda aberta,
 * preservando o nome do cliente, #pedido, itens e pagamentos parciais.
 */
export async function trocarMesaComanda(
  sessao: SessaoAtiva,
  comanda: Comanda,
  novaMesaBruta: string
): Promise<{ ok: boolean; msg: string; mesaAtualizada?: string }> {
  if (comanda.status !== 'ABERTA') {
    return { ok: false, msg: 'Apenas comandas abertas podem trocar de mesa.' };
  }

  const novaMesa = formatarPadraoEscrita(novaMesaBruta.trim());
  const mesaAnterior = String(comanda.mesa || '').trim();
  if (novaMesa === mesaAnterior) {
    return { ok: false, msg: 'A comanda já está nessa mesa/localização.' };
  }

  const empId = sessao.unidadeAtivaId;
  const rotuloAnterior = mesaAnterior || 'Sem mesa (Balcão)';
  const rotuloNovo = novaMesa || 'Sem mesa (Balcão)';
  const detalhesLog = `Comanda #${comanda.pedido} (${comanda.cliente}): "${rotuloAnterior}" → "${rotuloNovo}"`;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    if (novaMesa) {
      const { data: abertas } = await client
        .from('comandas')
        .select('id,pedido,cliente,mesa')
        .eq('empresa_id', empId)
        .eq('status', 'ABERTA');
      const ocupada = ((abertas || []) as Array<{ id: string; pedido?: string; cliente?: string; mesa?: string }>).find(
        (c) =>
          c.id !== comanda.id &&
          String(c.mesa || '').trim().toLowerCase() === novaMesa.toLowerCase()
      );
      if (ocupada) {
        return {
          ok: false,
          msg: `A mesa "${novaMesa}" já está ocupada pela comanda #${ocupada.pedido || ocupada.id} (${ocupada.cliente}).`
        };
      }
    }

    const { error } = await client
      .from('comandas')
      .update({ mesa: novaMesa })
      .eq('id', comanda.id)
      .eq('empresa_id', empId);

    if (error) {
      registrarErroOperacional('comandasMesaRepo.trocarMesaComanda', error, {
        empresaId: empId,
        comandaId: comanda.id
      });
      return { ok: false, msg: error.message };
    }

    const { error: logErr } = await client.from('auditoria_logs').insert({
      id: gerarId('LOG'),
      empresa_id: empId,
      data_hora: new Date().toISOString(),
      usuario: sessao.usuario.nome,
      acao: 'TROCA_MESA',
      detalhes: detalhesLog
    });
    if (logErr) {
      registrarErroOperacional('comandasMesaRepo.logTrocaMesa', logErr, { empresaId: empId }, 'aviso');
    }

    const snapCache = lerSnapshotOfflineCache(empId);
    if (snapCache) {
      snapCache.comandas = snapCache.comandas.map((c) =>
        c.id === comanda.id ? { ...c, mesa: novaMesa } : c
      );
      salvarSnapshotOfflineCache(empId, snapCache);
    }

    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      msg: `Comanda #${comanda.pedido} (${comanda.cliente}) movida para "${rotuloNovo}"!`,
      mesaAtualizada: novaMesa
    };
  }

  const db = loadLocalDb();
  if (novaMesa) {
    const ocupadaLocal = db.comandas.find(
      (c) =>
        c.empresa_id === empId &&
        c.id !== comanda.id &&
        String(c.status || '').trim().toUpperCase() === 'ABERTA' &&
        String(c.mesa || '').trim().toLowerCase() === novaMesa.toLowerCase()
    );
    if (ocupadaLocal) {
      return {
        ok: false,
        msg: `A mesa "${novaMesa}" já está ocupada pela comanda #${ocupadaLocal.pedido || ocupadaLocal.id} (${ocupadaLocal.cliente}).`
      };
    }
  }
  const alvo = db.comandas.find((c) => c.id === comanda.id && c.empresa_id === empId);
  if (!alvo) {
    return { ok: false, msg: 'Comanda não encontrada.' };
  }
  alvo.mesa = novaMesa;
  appendLocalLog(db, empId, sessao.usuario.nome, 'TROCA_MESA', detalhesLog);
  saveLocalDb(db);
  return {
    ok: true,
    msg: `Comanda #${comanda.pedido} (${comanda.cliente}) movida para "${rotuloNovo}"!`,
    mesaAtualizada: novaMesa
  };
}
