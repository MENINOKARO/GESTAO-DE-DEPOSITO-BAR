import {
  FileText,
  PackagePlus,
  Pencil,
  RefreshCw,
  Search,
  ShoppingBag
} from 'lucide-react';
import {
  formatarMoeda
} from '../../utils/formatters';
import { descreverDisponibilidadeProduto } from '../../utils/produtoDisponibilidade';
import type { EstoqueState } from '../../hooks/useEstoque';

export function ProdutosCatalogoTable({ e }: { e: EstoqueState }) {
  const {
    produtos,
    podeEditar,
    isVendedor,
    busca,
    setBusca,
    filtroEstoque,
    setFiltroEstoque,
    recalculando,
    setModalHistoricoCompras,
    modoVisualizacao,
    setModoVisualizacao,
    setFiltroHistNf,
    comprasSemNf,
    resumoEstoque,
    diasParaValidade,
    contagemFiltros,
    filtradosOrdenados,
    abrirModalNovoProduto,
    abrirModalGestaoProduto,
    handleAlternarAtivoProduto,
    handleRecalcularValores,
    abrirModalCompra
  } = e;

  return (
    <>
      {/* KPIs DE RESUMO DO ESTOQUE (OCULTO PARA VENDEDOR) */}
      {!isVendedor && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Total de Produtos</div>
            <div className="kpi-value">{resumoEstoque.totalProdutos}</div>
            <div className="kpi-sub">Itens cadastrados</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Valor a Custo</div>
            <div className="kpi-value" style={{ color: '#38bdf8' }}>
              {formatarMoeda(resumoEstoque.custoTotal)}
            </div>
            <div className="kpi-sub">Capital investido</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Valor de Venda</div>
            <div className="kpi-value" style={{ color: '#34d399' }}>
              {formatarMoeda(resumoEstoque.vendaTotal)}
            </div>
            <div className="kpi-sub">Potencial bruto</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Lucro Potencial</div>
            <div className="kpi-value" style={{ color: '#c4b5fd' }}>
              {formatarMoeda(resumoEstoque.lucroPotencial)}
            </div>
            <div className="kpi-sub">Venda menos custo</div>
          </div>
        </div>
      )}

      <div className="panel-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 240 }}>
            <div style={{ position: 'relative', flex: 1, maxWidth: 360 }}>
              <Search
                size={15}
                color="#94a3b8"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="field-input"
                placeholder="🔍 Filtrar por nome, categoria ou Código/ID..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                style={{ paddingLeft: 32 }}
              />
            </div>
            <span className="badge badge-purple">
              {filtradosOrdenados.length} de {produtos.length} produtos cadastrados
            </span>
          </div>
          {podeEditar && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                onClick={handleRecalcularValores}
                disabled={recalculando}
              >
                <RefreshCw size={14} className={recalculando ? 'spin-icon' : ''} />
                <span>{recalculando ? 'Recalculando...' : 'Recalcular Valores'}</span>
              </button>
              <button type="button" className="btn btn-primary" onClick={abrirModalCompra}>
                <ShoppingBag size={15} />
                <span>🛒 Compras</span>
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setFiltroHistNf('SEM_NF');
                  setModalHistoricoCompras(true);
                }}
                style={comprasSemNf.length > 0 ? { borderColor: '#f59e0b', color: '#fbbf24' } : undefined}
              >
                <FileText size={15} />
                <span>Notas / Compras</span>
                {comprasSemNf.length > 0 && (
                  <span className="nav-badge warn" style={{ marginLeft: 4 }}>
                    {comprasSemNf.length}
                  </span>
                )}
              </button>
              <button type="button" className="btn btn-success" onClick={abrirModalNovoProduto}>
                <PackagePlus size={15} />
                <span>➕ Novo Produto</span>
              </button>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 4 }}>
              Exibindo <strong>{filtradosOrdenados.length}</strong>:
            </span>
            <button
              type="button"
              className={`btn btn-xs ${filtroEstoque === 'TODOS' ? 'btn-primary' : ''}`}
              onClick={() => setFiltroEstoque('TODOS')}
            >
              Todos ({produtos.length})
            </button>
            <button
              type="button"
              className={`btn btn-xs ${filtroEstoque === 'DISPONIVEIS_HOJE' ? 'btn-primary' : ''}`}
              onClick={() => setFiltroEstoque('DISPONIVEIS_HOJE')}
            >
              📅 Hoje ({contagemFiltros.disponiveisHoje})
            </button>
            <button
              type="button"
              className={`btn btn-xs ${filtroEstoque === 'CRITICO' ? 'btn-primary' : ''}`}
              onClick={() => setFiltroEstoque('CRITICO')}
            >
              Crítico ({contagemFiltros.critico})
            </button>
            {contagemFiltros.valProx > 0 && (
              <button
                type="button"
                className={`btn btn-xs ${filtroEstoque === 'VALIDADE_PROXIMA' ? 'btn-primary' : ''}`}
                style={{ borderColor: 'rgba(245, 158, 11, 0.55)', color: '#fbbf24' }}
                onClick={() => setFiltroEstoque('VALIDADE_PROXIMA')}
              >
                ⏳ Validade Próxima ({contagemFiltros.valProx})
              </button>
            )}
            {contagemFiltros.vencidos > 0 && (
              <button
                type="button"
                className={`btn btn-xs ${filtroEstoque === 'VENCIDOS' ? 'btn-danger' : ''}`}
                style={{ borderColor: 'rgba(239, 68, 68, 0.55)', color: '#f87171' }}
                onClick={() => setFiltroEstoque('VENCIDOS')}
              >
                🚨 Vencidos ({contagemFiltros.vencidos})
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`btn btn-xs ${modoVisualizacao === 'cards' ? 'btn-primary' : ''}`}
              onClick={() => setModoVisualizacao('cards')}
            >
              Cards
            </button>
            <button
              type="button"
              className={`btn btn-xs ${modoVisualizacao === 'tabela' ? 'btn-primary' : ''}`}
              onClick={() => setModoVisualizacao('tabela')}
            >
              Lista
            </button>
          </div>
        </div>

        {modoVisualizacao === 'cards' ? (
          <div className="estoque-cards-grid">
            {filtradosOrdenados.map((p) => {
              const dispInfo = descreverDisponibilidadeProduto(p);
              const statusBadge =
                p.estoque_atual <= 0 ? (
                  <span className="badge badge-danger">CRÍTICO</span>
                ) : p.estoque_atual <= p.estoque_minimo ? (
                  <span className="badge badge-warn">BAIXO</span>
                ) : (
                  <span className="badge badge-ok">OK</span>
                );
              return (
                <div
                  key={p.id}
                  className="estoque-item-card"
                  style={p.ativo === false ? { opacity: 0.65 } : undefined}
                  onClick={() => abrirModalGestaoProduto(p)}
                  title={isVendedor ? 'Clique para consultar detalhes do produto' : 'Clique para gerenciar produto, margem e saldo'}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <code style={{ color: '#38bdf8', fontSize: 11.5 }}>{p.id}</code>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {dispInfo.agendado && (
                        <span className={`badge badge-${dispInfo.badgeTipo === 'neutral' ? 'ok' : dispInfo.badgeTipo}`}>
                          {dispInfo.textoCurto}
                        </span>
                      )}
                      {!isVendedor && (() => {
                        const dVal = diasParaValidade(p.data_validade);
                        if (dVal === null || dVal > 15 || p.estoque_atual <= 0) return null;
                        return (
                          <span className={`badge ${dVal <= 0 ? 'badge-danger' : 'badge-warn'}`}>
                            {dVal <= 0 ? 'VENCIDO' : `VAL. ${dVal}d`}
                          </span>
                        );
                      })()}
                      {!isVendedor && statusBadge}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15, color: '#f8fafc', lineHeight: 1.25 }}>{p.nome}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      {[p.categoria, p.marca, p.volume].filter(Boolean).join(' • ')}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: isVendedor ? '1fr 1fr' : '1fr 1fr 1fr', gap: 8, paddingTop: 6, borderTop: '1px solid rgba(148,163,184,0.14)' }}>
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Venda</div>
                      <div style={{ fontWeight: 800, color: '#34d399', fontSize: 14 }}>{formatarMoeda(p.preco_venda)}</div>
                    </div>
                    {!isVendedor && (
                      <div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Custo</div>
                        <div style={{ fontWeight: 700, color: '#cbd5e1', fontSize: 13 }}>{formatarMoeda(p.custo_medio)}</div>
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Estoque</div>
                      <div style={{ fontWeight: 800, color: '#f8fafc', fontSize: 14 }}>
                        {p.estoque_atual} un
                        {!isVendedor && (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 500 }}> / mín {p.estoque_minimo}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        abrirModalGestaoProduto(p);
                      }}
                    >
                      <Pencil size={12} /> {podeEditar ? 'Ajustar' : 'Detalhes'}
                    </button>
                    {podeEditar && (
                      <button
                        type="button"
                        className={`btn btn-xs ${p.ativo === false ? 'btn-success' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAlternarAtivoProduto(p);
                        }}
                        title={p.ativo === false ? 'Reativar prato no cardápio' : 'Pausar prato no cardápio'}
                      >
                        {p.ativo === false ? 'Ativar' : 'Pausar'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Código/ID</th>
                <th>Produto</th>
                <th>Categoria</th>
                <th>Preço Venda</th>
                {!isVendedor && <th>Custo Médio</th>}
                <th>{isVendedor ? 'Estoque' : 'Estoque Atual'}</th>
                {!isVendedor && <th>Mínimo</th>}
                {!isVendedor && <th>Status</th>}
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtradosOrdenados.map((p) => {
                const dispInfo = descreverDisponibilidadeProduto(p);
                const statusBadge =
                  p.estoque_atual <= 0 ? (
                    <span className="badge badge-danger">CRÍTICO</span>
                  ) : p.estoque_atual <= p.estoque_minimo ? (
                    <span className="badge badge-warn">BAIXO</span>
                  ) : (
                    <span className="badge badge-ok">OK</span>
                  );
                return (
                  <tr
                    key={p.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => abrirModalGestaoProduto(p)}
                    title={isVendedor ? 'Clique para consultar detalhes do produto' : 'Clique para gerenciar produto, margem e saldo'}
                  >
                    <td>
                      <code style={{ color: '#38bdf8', fontSize: 12 }}>{p.id}</code>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{p.nome}</div>
                      {(p.marca || p.volume) && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {[p.marca, p.volume].filter(Boolean).join(' • ')}
                        </div>
                      )}
                      {(() => {
                        if (!p.data_validade) return null;
                        const ms = new Date(`${p.data_validade}T12:00:00`).getTime();
                        if (Number.isNaN(ms)) return null;
                        const dias = Math.ceil((ms - Date.now()) / 86400000);
                        if (dias > 15) {
                          return (
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              Validade: {p.data_validade.split('-').reverse().join('/')}
                            </div>
                          );
                        }
                        return (
                          <div style={{ marginTop: 2 }}>
                            <span className={`badge ${dias <= 0 ? 'badge-danger' : 'badge-warn'}`}>
                              {dias <= 0
                                ? `VENCIDO (${p.data_validade.split('-').reverse().join('/')})`
                                : `Vence em ${dias}d — Promover venda`}
                            </span>
                          </div>
                        );
                      })()}
                    </td>
                    <td>{p.categoria}</td>
                    <td style={{ color: '#34d399', fontWeight: 700 }}>{formatarMoeda(p.preco_venda)}</td>
                    {!isVendedor && <td>{formatarMoeda(p.custo_medio)}</td>}
                    <td style={{ fontWeight: 700 }}>{p.estoque_atual} un</td>
                    {!isVendedor && <td>{p.estoque_minimo} un</td>}
                    {!isVendedor && (
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                          {dispInfo.agendado && (
                            <span className={`badge badge-${dispInfo.badgeTipo === 'neutral' ? 'ok' : dispInfo.badgeTipo}`}>
                              {dispInfo.textoCurto}
                            </span>
                          )}
                          {statusBadge}
                          {(() => {
                            const dVal = diasParaValidade(p.data_validade);
                            if (dVal === null || dVal > 15 || p.estoque_atual <= 0) return null;
                            return (
                              <span className={`badge ${dVal <= 0 ? 'badge-danger' : 'badge-warn'}`}>
                                {dVal <= 0 ? 'VENCIDO' : `VAL. ${dVal}d`}
                              </span>
                            );
                          })()}
                        </div>
                      </td>
                    )}
                    <td>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            abrirModalGestaoProduto(p);
                          }}
                        >
                          <Pencil size={12} /> {podeEditar ? 'Ajustar' : 'Ver'}
                        </button>
                        {podeEditar && (
                          <button
                            type="button"
                            className={`btn btn-xs ${p.ativo === false ? 'btn-success' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleAlternarAtivoProduto(p);
                            }}
                          >
                            {p.ativo === false ? 'Ativar' : 'Pausar'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </div>

    </>
  );
}
