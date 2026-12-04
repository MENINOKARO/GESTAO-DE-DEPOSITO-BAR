import type { ChangeEvent } from 'react';
import {
  Building,
  Save
} from 'lucide-react';
import {
  PagamentoAssinaturaCard
} from '../PagamentoAssinaturaCard';
import {
  formatarChavePixPorTipo,
  normalizarChavePixBCB,
  type TipoChavePix
} from '../../utils/pixPayload';
import {
  formatarCidadeUf,
  formatarCpfCnpjBr,
  formatarTelefoneBr,
  formatarTextoInicialMaiuscula
} from '../../utils/formatters';
import type { ConfigTabState } from '../../hooks/useConfigTab';

export function ConfigEmpresaForm({ cfg }: { cfg: ConfigTabState }) {
  const {
    sessao,
    snapshot,
    onNotify,
    onAtualizarDados,
    emp,
    isAdmin,
    nome,
    setNome,
    donoNome,
    setDonoNome,
    cnpj,
    setCnpj,
    telefone,
    setTelefone,
    endereco,
    setEndereco,
    cidade,
    setCidade,
    instagramEmp,
    setInstagramEmp,
    facebookEmp,
    setFacebookEmp,
    chavePix,
    setChavePix,
    tipoChavePix,
    handleSelecionarTipoChavePix,
    empresaDirtyRef,
    taxaDeliveryPadrao,
    setTaxaDeliveryPadrao,
    descontoMaximoDinheiroInput,
    setDescontoMaximoDinheiroInput,
    normalizarPercentualDescontoInput,
    logoUrl,
    setLogoUrl,
    configMasterPublica,
    tipoUnidade,
    setTipoUnidade,
    nomeNovaUnidade,
    setNomeNovaUnidade,
    copiarProdutos,
    setCopiarProdutos,
    copiarClientes,
    setCopiarClientes,
    busy,
    handleSalvarEmpresa,
    handleCriarUnidade
  } = cfg;

  return (
    <>
      {/* 1. ASSINATURA & PLANO */}
      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ fontSize: 16 }}>💳 Assinatura &amp; Plano</h3>
          <span className="badge badge-ok">
            Plano {emp.plano} • {emp.status_assinatura}
          </span>
        </div>

        <PagamentoAssinaturaCard
          sessao={sessao}
          planoAtual={emp.plano || 'PRO'}
          movimentacaoMes={snapshot.kpis?.faturamentoMes || 0}
          configMaster={configMasterPublica}
          onNotify={onNotify}
          onAtualizado={onAtualizarDados}
        />
      </div>

<form onSubmit={handleSalvarEmpresa} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* 2. DADOS DA EMPRESA & LOGOMARCA */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ fontSize: 16, marginBottom: 4 }}>🏢 Dados da Empresa &amp; Endereço</h3>
          <div>
            <label className="field-label">Nome Fantasia</label>
            <input className="field-input" value={nome} onChange={(e) => setNome(e.target.value)} required />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Responsável / Dono</label>
              <input className="field-input" value={donoNome} onChange={(e) => setDonoNome(formatarTextoInicialMaiuscula(e.target.value))} />
            </div>
            <div>
              <label className="field-label">CNPJ / CPF</label>
              <input className="field-input" placeholder="00.000.000/0001-00" value={cnpj} onChange={(e) => setCnpj(formatarCpfCnpjBr(e.target.value))} />
            </div>
            <div>
              <label className="field-label">Telefone / WhatsApp</label>
              <input className="field-input" placeholder="(11) 99999-9999" value={telefone} onChange={(e) => setTelefone(formatarTelefoneBr(e.target.value))} />
            </div>
            <div>
              <label className="field-label">Cidade / UF</label>
              <input className="field-input" placeholder="Ex.: Salvador / BA" value={cidade} onChange={(e) => setCidade(formatarCidadeUf(e.target.value))} />
            </div>
          </div>
          <div>
            <label className="field-label">Endereço Completo (Cabeçalho da Impressão)</label>
            <input
              className="field-input"
              placeholder="Ex.: Rua das Flores, 123 - Centro"
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label">Instagram da Empresa (Rodapé)</label>
              <input
                className="field-input"
                placeholder="Ex.: @sualoja"
                value={instagramEmp}
                onChange={(e) => setInstagramEmp(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label">Facebook da Empresa (Rodapé)</label>
              <input
                className="field-input"
                placeholder="Ex.: fb.com/sualoja"
                value={facebookEmp}
                onChange={(e) => setFacebookEmp(e.target.value)}
              />
            </div>
          </div>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(139, 92, 246, 0.08)',
              border: '1px solid rgba(139, 92, 246, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}
          >
            <label className="field-label" style={{ marginBottom: 0 }}>
              Logomarca da Empresa (exibida acima do Cardápio no Robô)
            </label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt="Logo da Empresa"
                  style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, background: '#fff', padding: 2 }}
                />
              )}
              <div style={{ flex: 1, minWidth: 180, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input
                  className="field-input"
                  placeholder="Cole a URL da logo (https://...) ou envie abaixo"
                  value={logoUrl.startsWith('data:') ? 'Imagem carregada localmente (pronta para salvar)' : logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <label className="btn btn-xs btn-primary" style={{ cursor: 'pointer' }}>
                    Selecionar Imagem (Logo)
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const img = new Image();
                          img.onload = () => {
                            const maxDim = 360;
                            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                            const w = Math.max(1, Math.round(img.width * scale));
                            const h = Math.max(1, Math.round(img.height * scale));
                            const canvas = document.createElement('canvas');
                            canvas.width = w;
                            canvas.height = h;
                            const ctx = canvas.getContext('2d');
                            if (ctx) {
                              ctx.drawImage(img, 0, 0, w, h);
                              empresaDirtyRef.current = true;
                              setLogoUrl(canvas.toDataURL('image/jpeg', 0.85));
                              onNotify('Logomarca carregada! Clique em "Salvar Configurações" para gravar.', 'info');
                            }
                          };
                          img.src = String(reader.result || '');
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => {
                        empresaDirtyRef.current = true;
                        setLogoUrl('');
                      }}
                    >
                      Remover Logo
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
              <Save size={14} /> Salvar Dados da Empresa
            </button>
          </div>
        </div>

        {/* 3. PIX, DELIVERY & DESCONTO */}
        <div className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ fontSize: 16, marginBottom: 4 }}>💠 PIX, Delivery &amp; Desconto</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <div>
              <label className="field-label">Chave PIX</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {tipoChavePix === 'TELEFONE' && (
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#34d399', whiteSpace: 'nowrap' }}>
                    +55
                  </span>
                )}
                <input
                  className="field-input"
                  placeholder={
                    tipoChavePix === 'CPF'
                      ? '000.000.000-00'
                      : tipoChavePix === 'CNPJ'
                        ? '00.000.000/0000-00'
                        : tipoChavePix === 'TELEFONE'
                          ? '(00) 00000-0000'
                          : tipoChavePix === 'EMAIL'
                            ? 'pix@empresa.com'
                            : 'Chave aleatória (UUID)'
                  }
                  value={chavePix}
                  onChange={(e) => {
                    empresaDirtyRef.current = true;
                    setChavePix(formatarChavePixPorTipo(e.target.value, tipoChavePix));
                  }}
                />
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                {(
                  [
                    { id: 'CPF', label: 'CPF' },
                    { id: 'CNPJ', label: 'CNPJ' },
                    { id: 'EMAIL', label: 'E-mail' },
                    { id: 'TELEFONE', label: 'Telefone' },
                    { id: 'ALEATORIA', label: 'Aleatória' }
                  ] as Array<{ id: TipoChavePix; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`btn btn-xs ${tipoChavePix === opt.id ? 'btn-primary' : ''}`}
                    style={
                      tipoChavePix === opt.id
                        ? undefined
                        : { opacity: 0.78, borderColor: 'var(--border-subtle)' }
                    }
                    onClick={() => handleSelecionarTipoChavePix(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {chavePix.trim() && (
                <div style={{ fontSize: 11.5, color: '#34d399', marginTop: 4, fontWeight: 600 }}>
                  Chave BCB padronizada:{' '}
                  <span style={{ fontFamily: 'monospace' }}>
                    {normalizarChavePixBCB(chavePix, tipoChavePix)}
                  </span>
                </div>
              )}
            </div>
            <div>
              <label className="field-label">Taxa Delivery Padrão (R$)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#34d399' }}>R$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="field-input"
                  placeholder="5,00"
                  value={taxaDeliveryPadrao.replace('.', ',')}
                  onChange={(e) => setTaxaDeliveryPadrao(e.target.value.replace(/[^0-9.,]/g, ''))}
                  onBlur={() => {
                    const num = Math.max(0, parseFloat(taxaDeliveryPadrao.replace(',', '.')) || 0);
                    setTaxaDeliveryPadrao(num.toFixed(2));
                  }}
                />
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                Padrão R$ 5,00 (editável). Replicada no Delivery e no Robô.
              </div>
            </div>
            <div>
              <label className="field-label">Limite Desconto Dinheiro (%)</label>
              <input
                type="text"
                inputMode="decimal"
                className="field-input"
                placeholder="0%"
                value={descontoMaximoDinheiroInput}
                onChange={(e) => {
                  empresaDirtyRef.current = true;
                  setDescontoMaximoDinheiroInput(e.target.value.replace(/[^0-9.,%]/g, ''));
                }}
                onBlur={() => {
                  const norm = normalizarPercentualDescontoInput(descontoMaximoDinheiroInput);
                  const val = parseFloat(norm.replace('%', '').replace(',', '.')) || 0;
                  setDescontoMaximoDinheiroInput(val > 0 ? norm : '');
                }}
              />
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                Teto p/ Gerente e Vendedor (somente em Dinheiro).
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
              <Save size={14} /> Salvar PIX, Delivery &amp; Desconto
            </button>
          </div>
        </div>

<div style={{ display: 'flex', justifyContent: 'flex-end' }}>
  <button type="submit" className="btn btn-primary" disabled={busy}><Save size={15} /> {busy ? 'Salvando...' : 'Salvar Dados da Empresa'}</button>
</div>
</form>
      {/* 3. EXPANSÃO DE REDE: NOVA FILIAL / NOVA EMPRESA (EXCLUSIVO ADMIN) */}
      {isAdmin && (
        <div className="panel-card">
          <h3 style={{ fontSize: 16, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building size={16} color="#c4b5fd" />
            <span>{isAdmin ? 'Criar Nova Filial ou Nova Empresa' : 'Expansão de Rede — Nova Filial'}</span>
          </h3>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.45 }}>
            {isAdmin
              ? 'Filial mantém seu acesso de Dono e libera o Seletor de Unidades no Dashboard. Nova Empresa abre ambiente isolado com tela de Boas-Vindas para o cliente criar o próprio Dono.'
              : 'Crie uma nova filial vinculada ao seu painel (mesmo login e senha). O Seletor de Unidades aparecerá automaticamente no topo.'}
          </p>

          <form onSubmit={handleCriarUnidade} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {isAdmin && (
              <div>
                <label className="field-label">Tipo de Replicação</label>
                <select
                  className="field-select"
                  value={tipoUnidade}
                  onChange={(e) => setTipoUnidade(e.target.value as 'FILIAL' | 'NOVA_EMPRESA')}
                >
                  <option value="FILIAL">Nova Filial (mesma rede, mesmo Dono, aparece no seletor)</option>
                  <option value="NOVA_EMPRESA">Nova Empresa (ambiente isolado, Boas-Vindas no 1º acesso)</option>
                </select>
              </div>
            )}

            <div>
              <label className="field-label">Nome da Unidade / Empresa *</label>
              <input
                className="field-input"
                placeholder="Ex: Unidade Centro - Filial 2"
                value={nomeNovaUnidade}
                onChange={(e) => setNomeNovaUnidade(e.target.value)}
                required
              />
            </div>

            {(!isAdmin || tipoUnidade === 'FILIAL') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: '#cbd5e1' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={copiarProdutos}
                    onChange={(e) => setCopiarProdutos(e.target.checked)}
                  />
                  <span>Copiar catálogo de produtos (com estoque zerado)</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={copiarClientes}
                    onChange={(e) => setCopiarClientes(e.target.checked)}
                  />
                  <span>Copiar base de clientes da Matriz</span>
                </label>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Building size={15} />{' '}
              {!isAdmin || tipoUnidade === 'FILIAL' ? 'Criar Nova Filial' : 'Criar Nova Empresa'}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
