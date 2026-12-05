import type { Comanda, SessaoAtiva } from '../../types/domain';
import { formatarPadraoEscrita, gerarId } from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';
import { lerSnapshotOfflineCache, salvarSnapshotOfflineCache } from '../offlineSyncService';
import { appendLocalLog, loadLocalDb, saveLocalDb } from './localDbSeed';
import { getTenantSupabaseClient, notificarPlanilhaPosMutacao } from './sharedRepoHelpers';

/**
 * Atualiza a identificação (Mesa / Cliente) de uma comanda aberta sem alterar itens,
 * número do pedido ou pagamentos já registrados (Cenário 1: troca para mesa livre).
 */
export async function renomearMesaComanda(
  sessao: SessaoAtiva,
  comanda: Comanda,
  novoNomeBruto: string
): Promise<{ ok: boolean; msg: string; nomeAtualizado?: string }> {
  if (comanda.status !== 'ABERTA') {
    return { ok: false, msg: 'Apenas comandas abertas podem trocar de mesa/identificação.' };
  }

  const nomeLimpo = formatarPadraoEscrita(novoNomeBruto.trim());
  if (!nomeLimpo) {
    return { ok: false, msg: 'Informe a nova mesa ou nome do cliente.' };
  }
  if (nomeLimpo === String(comanda.cliente || '').trim()) {
    return { ok: false, msg: 'A comanda já está identificada com esse nome/mesa.' };
  }

  const empId = sessao.unidadeAtivaId;
  const anterior = String(comanda.cliente || 'Balcão').trim();
  const detalhesLog = `Comanda #${comanda.pedido}: "${anterior}" → "${nomeLimpo}"`;

  const client = getTenantSupabaseClient(sessao);
  if (client) {
    const { error } = await client
      .from('comandas')
      .update({ cliente: nomeLimpo })
      .eq('id', comanda.id)
      .eq('empresa_id', empId);

    if (error) {
      registrarErroOperacional('comandasMesaRepo.renomearMesaComanda', error, {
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
        c.id === comanda.id ? { ...c, cliente: nomeLimpo } : c
      );
      salvarSnapshotOfflineCache(empId, snapCache);
    }

    notificarPlanilhaPosMutacao(sessao);
    return {
      ok: true,
      msg: `Comanda #${comanda.pedido} transferida para "${nomeLimpo}"!`,
      nomeAtualizado: nomeLimpo
    };
  }

  const db = loadLocalDb();
  const alvo = db.comandas.find((c) => c.id === comanda.id && c.empresa_id === empId);
  if (!alvo) {
    return { ok: false, msg: 'Comanda não encontrada.' };
  }
  alvo.cliente = nomeLimpo;
  appendLocalLog(db, empId, sessao.usuario.nome, 'TROCA_MESA', detalhesLog);
  saveLocalDb(db);
  return {
    ok: true,
    msg: `Comanda #${comanda.pedido} transferida para "${nomeLimpo}"!`,
    nomeAtualizado: nomeLimpo
  };
}
