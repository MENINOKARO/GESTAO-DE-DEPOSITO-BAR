import {
  Printer,
  Save
} from 'lucide-react';
import {
  conectarImpressoraBluetooth,
  conectarImpressoraSerialCom,
  desconectarImpressoraTermica,
  getStatusImpressoraBluetooth,
  setAutoPrintDeliveryEmpresa,
  setLarguraTermicaEmpresa,
  testarImpressaoTermica
} from '../../services/thermalPrintService';
import type {
  LarguraBobinaTermica
} from '../../services/thermalPrintService';
import type { ConfigTabState } from '../../hooks/useConfigTab';

export function ConfigImpressoraTermica({ cfg }: { cfg: ConfigTabState }) {
  const {
    onNotify,
    emp,
    endereco,
    permitirEstoqueNegativo,
    setPermitirEstoqueNegativo,
    autoRefresh,
    setAutoRefresh,
    intervaloRefreshMin,
    setIntervaloRefreshMin,
    backupAuto,
    setBackupAuto,
    larguraTermica,
    setLarguraTermica,
    autoPrintDelivery,
    setAutoPrintDelivery,
    busy,
    handleSalvarEmpresa
  } = cfg;

  return (
    <>
<form onSubmit={handleSalvarEmpresa} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* 6. IMPRESSORA TÉRMICA */}
        <div
          className="panel-card"
          style={{
            borderColor: 'rgba(139, 92, 246, 0.28)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10
          }}
        >
          <h3 style={{ fontSize: 16, color: '#ddd6fe', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Printer size={16} /> Impressora Térmica (Delivery &amp; Relatórios)
            {getStatusImpressoraBluetooth().conectada && (
              <span style={{ color: '#34d399', fontSize: 12 }}>• {getStatusImpressoraBluetooth().nome}</span>
            )}
          </h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-xs btn-primary"
              onClick={async () => {
                const r = await conectarImpressoraBluetooth();
                onNotify(r.msg, r.ok ? 'success' : 'warning');
              }}
            >
              Conectar Bluetooth
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={async () => {
                const r = await conectarImpressoraSerialCom();
                onNotify(r.msg, r.ok ? 'success' : 'warning');
              }}
            >
              Porta COM (Serial)
            </button>
            <button
              type="button"
              className="btn btn-xs btn-success"
              onClick={async () => {
                const r = await testarImpressaoTermica({ ...emp, endereco }, larguraTermica);
                onNotify(r.msg, r.ok ? 'success' : 'warning');
              }}
            >
              Testar Impressão
            </button>
            {getStatusImpressoraBluetooth().conectada && (
              <button
                type="button"
                className="btn btn-xs btn-danger"
                onClick={async () => {
                  await desconectarImpressoraTermica();
                  onNotify('Impressora térmica desconectada.', 'info');
                }}
              >
                Desconectar
              </button>
            )}
            <select
              className="field-select"
              style={{ padding: '4px 8px', fontSize: 12 }}
              value={larguraTermica}
              onChange={(e) => {
                const v = e.target.value as LarguraBobinaTermica;
                setLarguraTermica(v);
                setLarguraTermicaEmpresa(emp.id, v);
                onNotify(`Bobina térmica definida para ${v}.`, 'info');
              }}
            >
              <option value="80mm">Bobina 80mm</option>
              <option value="58mm">Bobina 58mm</option>
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoPrintDelivery}
                onChange={(e) => {
                  const v = e.target.checked;
                  setAutoPrintDelivery(v);
                  setAutoPrintDeliveryEmpresa(emp.id, v);
                }}
              />
              <span>Auto-imprimir novos pedidos</span>
            </label>
          </div>
        </div>

        {/* 8. OPERAÇÃO, ESTOQUE & BACKUP */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16 }}>⚙️ Operação, Estoque &amp; Backup</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5, color: '#cbd5e1' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={permitirEstoqueNegativo}
                onChange={(e) => setPermitirEstoqueNegativo(e.target.checked)}
              />
              <span>Permitir Venda com Estoque Negativo</span>
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                />
                <span>Auto-Refresh do Painel</span>
              </label>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Intervalo (min):</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  className="field-input"
                  style={{ width: 72, padding: '4px 8px', fontSize: 12 }}
                  value={intervaloRefreshMin}
                  onChange={(e) => setIntervaloRefreshMin(e.target.value)}
                  disabled={!autoRefresh}
                />
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={backupAuto}
                onChange={(e) => setBackupAuto(e.target.checked)}
              />
              <span>Backup Automático</span>
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={busy}>
              <Save size={15} /> Salvar Todas as Configurações
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
