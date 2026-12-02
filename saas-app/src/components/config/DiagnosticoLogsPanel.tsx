import { useState } from 'react';
import { RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import {
  limparLogsOperacionais,
  obterLogsOperacionais,
  type EventoLogOperacional
} from '../../services/loggerService';
import { formatarDataHoraBr } from '../../utils/formatters';

export function DiagnosticoLogsPanel() {
  const [logs, setLogs] = useState<EventoLogOperacional[]>(() => obterLogsOperacionais());

  function atualizarLogs() {
    setLogs(obterLogsOperacionais());
  }

  function handleLimpar() {
    limparLogsOperacionais();
    setLogs([]);
  }

  return (
    <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={17} color="#fbbf24" />
            <span>Diagnóstico &amp; Logs Operacionais ({logs.length})</span>
          </h3>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Últimos eventos capturados em memória e erros críticos persistidos offline para suporte técnico.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={atualizarLogs}>
            <RefreshCw size={14} /> Atualizar
          </button>
          <button type="button" className="btn btn-sm btn-danger" onClick={handleLimpar} disabled={logs.length === 0}>
            <Trash2 size={14} /> Limpar Logs
          </button>
        </div>
      </div>

      {logs.length === 0 ? (
        <div style={{ padding: 14, borderRadius: 10, background: 'rgba(15, 23, 42, 0.4)', color: 'var(--text-muted)', fontSize: 12.5 }}>
          Nenhum erro operacional registrado nesta sessão.
        </div>
      ) : (
        <div className="table-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Data/Hora</th>
                <th>Nível</th>
                <th>Contexto</th>
                <th>Mensagem</th>
              </tr>
            </thead>
            <tbody>
              {logs.slice(0, 30).map((log) => (
                <tr key={log.id}>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>{formatarDataHoraBr(log.timestamp)}</td>
                  <td>
                    <span
                      className={`badge ${log.nivel === 'critico' ? 'badge-danger' : 'badge-warn'}`}
                      style={{ fontSize: 10.5 }}
                    >
                      {log.nivel.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ fontFamily: 'monospace', fontSize: 11.5 }}>{log.contexto}</td>
                  <td style={{ fontSize: 12, color: '#cbd5e1' }}>{log.mensagem}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
