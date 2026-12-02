import {
  Calendar,
  CloudUpload,
  FileDown,
  FileSpreadsheet,
  FolderDown,
  Printer,
  Share2,
  X
} from 'lucide-react';
import {
  baixarPdfRelatorio,
  compartilharRelatorioMultiDispositivo,
  gerarPdfBlobRelatorio,
  imprimirPdfRelatorioA4
} from '../../services/pdfReportService';
import {
  salvarArquivoNaPastaLocal
} from '../../services/localFolderService';
import {
  enviarPdfParaGoogleDrive
} from '../../services/googleDriveMirrorService';
import type {
  CategoriaRelatorio
} from '../../types/domain';
import type {
  PresetRelatorio
} from '../../hooks/useCentralOperacional';
import type { CentralOperacionalState } from '../../hooks/useCentralOperacional';

export function CentralRelatoriosView({ c }: { c: CentralOperacionalState }) {
  const {
    snapshot,
    onNotify,
    busy,
    modalRelatoriosAberto,
    setModalRelatoriosAberto,
    catRelatorio,
    setCatRelatorio,
    presetRel,
    setPresetRel,
    dataIniRel,
    setDataIniRel,
    dataFimRel,
    setDataFimRel,
    relatorioGerado,
    executarAcaoComBusy
  } = c;

  return (
    <>
      {modalRelatoriosAberto && (
        <div className="modal-overlay" style={{ zIndex: 85 }}>
          <div
            className="panel-card"
            style={{
              maxWidth: 940,
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              borderColor: 'var(--border-accent)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileSpreadsheet size={18} color="#34d399" />
                <span>Central de Relatórios — {relatorioGerado.titulo}</span>
              </h3>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => setModalRelatoriosAberto(false)}
              >
                <X size={15} />
              </button>
            </div>

            {/* SELETOR DE CATEGORIA + PERÍODOS RÁPIDOS */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(
                  [
                    ['Financeiro', 'Financeiro'],
                    ['Estoque', 'Estoque'],
                    ['Compras', 'Compras'],
                    ['Auditoria_Logs', 'Auditoria & Logs']
                  ] as [CategoriaRelatorio, string][]
                ).map(([c, label]) => (
                  <button
                    key={c}
                    type="button"
                    className={`btn btn-xs ${catRelatorio === c ? 'btn-primary' : ''}`}
                    onClick={() => setCatRelatorio(c)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <Calendar size={14} color="#94a3b8" />
                {(
                  [
                    ['ESTE_MES', 'Este Mês'],
                    ['MES_ANTERIOR', 'Mês Anterior'],
                    ['HOJE', 'Hoje'],
                    ['7_DIAS', 'Últimos 7 Dias'],
                    ['PERSONALIZADO', 'Personalizado Data a Data'],
                    ['TUDO', 'Histórico Completo (Tudo)']
                  ] as [PresetRelatorio, string][]
                ).map(([p, label]) => (
                  <button
                    key={p}
                    type="button"
                    className={`btn btn-xs ${presetRel === p ? 'btn-success' : ''}`}
                    onClick={() => setPresetRel(p)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {presetRel === 'PERSONALIZADO' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
                  <div>
                    <label className="field-label">Data Inicial</label>
                    <input
                      type="date"
                      className="field-input"
                      value={dataIniRel}
                      onChange={(e) => setDataIniRel(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Data Final</label>
                    <input
                      type="date"
                      className="field-input"
                      value={dataFimRel}
                      onChange={(e) => setDataFimRel(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 4 KPIS DO RELATÓRIO */}
            <div className="kpi-grid" style={{ marginBottom: 14 }}>
              {relatorioGerado.resumo.map((r) => (
                <div key={r.label} className="kpi-card" style={{ padding: 10 }}>
                  <div className="kpi-label">{r.label}</div>
                  <div className="kpi-value" style={{ fontSize: 18 }}>
                    {r.valor}
                  </div>
                </div>
              ))}
            </div>

            {/* AÇÕES DE EXPORTAÇÃO */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  baixarPdfRelatorio(relatorioGerado, snapshot.empresa.nome);
                  onNotify(`PDF "${relatorioGerado.nomeArquivoPdf}" baixado!`, 'success');
                }}
              >
                <FileDown size={14} /> Baixar PDF
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => imprimirPdfRelatorioA4(relatorioGerado, snapshot.empresa.nome)}
              >
                <Printer size={14} /> Imprimir A4
              </button>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  const res = await compartilharRelatorioMultiDispositivo(
                    relatorioGerado,
                    snapshot.empresa.nome
                  );
                  onNotify(res.msg, res.ok ? 'success' : 'info');
                }}
              >
                <Share2 size={14} /> Compartilhar
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() =>
                  void executarAcaoComBusy(async () => {
                    const blob = gerarPdfBlobRelatorio(relatorioGerado, snapshot.empresa.nome);
                    const res = await salvarArquivoNaPastaLocal(
                      snapshot.empresa.nome,
                      relatorioGerado.categoria,
                      relatorioGerado.subpastaMes,
                      relatorioGerado.nomeArquivoPdf,
                      blob
                    );
                    onNotify(res.msg, res.ok ? 'success' : 'warning');
                  })
                }
              >
                <FolderDown size={14} /> Pasta PC
              </button>
              <button
                type="button"
                className="btn btn-success"
                disabled={busy}
                onClick={() =>
                  void executarAcaoComBusy(async () => {
                    const blob = gerarPdfBlobRelatorio(relatorioGerado, snapshot.empresa.nome);
                    const res = await enviarPdfParaGoogleDrive(
                      snapshot.empresa.id,
                      snapshot.empresa.nome,
                      relatorioGerado.categoria,
                      relatorioGerado.subpastaMes,
                      relatorioGerado.nomeArquivoPdf,
                      blob
                    );
                    onNotify(res.msg, res.ok ? 'success' : 'warning');
                  })
                }
              >
                <CloudUpload size={14} /> Salvar Drive
              </button>
            </div>

            {/* PRÉVIA TABULAR (ATÉ 50 LINHAS) */}
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {relatorioGerado.colunas.map((col) => (
                      <th key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {relatorioGerado.linhas.length === 0 ? (
                    <tr>
                      <td
                        colSpan={relatorioGerado.colunas.length || 1}
                        style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}
                      >
                        Nenhum registro encontrado para o período selecionado.
                      </td>
                    </tr>
                  ) : (
                    relatorioGerado.linhas.slice(0, 50).map((linha, idx) => (
                      <tr key={idx}>
                        {linha.map((cel, cIdx) => (
                          <td key={cIdx}>{cel}</td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {relatorioGerado.linhas.length > 50 && (
              <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                Exibindo 50 de {relatorioGerado.linhas.length} linhas na prévia. O PDF exporta o relatório completo.
              </div>
            )}
          </div>
        </div>
      )}

    </>
  );
}
