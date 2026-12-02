import {
  X
} from 'lucide-react';
import {
  formatarCidadeUf,
  formatarCpfCnpjBr,
  formatarTelefoneBr
} from '../../utils/formatters';
import type {
  PerfilUsuario,
  PlanoSaas,
  StatusAssinatura
} from '../../types/domain';
import type { AdminMasterState } from '../../hooks/useAdminMaster';

export function AdminCadastrosModals({ m }: { m: AdminMasterState }) {
  const {
    busy,
    dados,
    empEditando,
    setEmpEditando,
    editPlano,
    setEditPlano,
    editStatus,
    setEditStatus,
    editValidoAte,
    setEditValidoAte,
    modalNovaEmp,
    setModalNovaEmp,
    novaEmpNome,
    setNovaEmpNome,
    novaEmpDono,
    setNovaEmpDono,
    novaEmpCnpj,
    setNovaEmpCnpj,
    novaEmpTel,
    setNovaEmpTel,
    novaEmpCidade,
    setNovaEmpCidade,
    novaEmpPlano,
    setNovaEmpPlano,
    novaEmpStatus,
    setNovaEmpStatus,
    novaEmpValidoAte,
    setNovaEmpValidoAte,
    novaEmpUser,
    setNovaEmpUser,
    novaEmpEmail,
    setNovaEmpEmail,
    novaEmpSenha,
    setNovaEmpSenha,
    modalNovoUsr,
    setModalNovoUsr,
    novoUsrEmpId,
    setNovoUsrEmpId,
    novoUsrUsername,
    setNovoUsrUsername,
    novoUsrNome,
    setNovoUsrNome,
    novoUsrEmail,
    setNovoUsrEmail,
    novoUsrPerfil,
    setNovoUsrPerfil,
    novoUsrSenha,
    setNovoUsrSenha,
    usrEditando,
    setUsrEditando,
    editUsrNome,
    setEditUsrNome,
    editUsrUsername,
    setEditUsrUsername,
    editUsrEmail,
    setEditUsrEmail,
    editUsrPerfil,
    setEditUsrPerfil,
    editUsrSenha,
    setEditUsrSenha,
    handleSalvarLicencaModal,
    handleCriarEmpresaMaster,
    handleCriarUsuarioGlobal,
    handleSalvarEdicaoUsuario
  } = m;

  return (
    <>
      {modalNovaEmp && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: 520 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16 }}>Cadastrar Nova Empresa + Dono</h3>
              <button type="button" className="btn btn-xs" onClick={() => setModalNovaEmp(false)}><X size={14} /></button>
            </div>
            <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={handleCriarEmpresaMaster}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Nome da Empresa *</label>
                  <input className="field-input" required value={novaEmpNome} onChange={(e) => setNovaEmpNome(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Nome do Responsável / Dono</label>
                  <input className="field-input" value={novaEmpDono} onChange={(e) => setNovaEmpDono(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">CNPJ / CPF</label>
                  <input className="field-input" placeholder="00.000.000/0001-00" value={novaEmpCnpj} onChange={(e) => setNovaEmpCnpj(formatarCpfCnpjBr(e.target.value))} />
                </div>
                <div>
                  <label className="field-label">Telefone / WhatsApp</label>
                  <input className="field-input" placeholder="(11) 99999-9999" value={novaEmpTel} onChange={(e) => setNovaEmpTel(formatarTelefoneBr(e.target.value))} />
                </div>
                <div>
                  <label className="field-label">Cidade / UF</label>
                  <input className="field-input" placeholder="Ex.: Salvador / BA" value={novaEmpCidade} onChange={(e) => setNovaEmpCidade(formatarCidadeUf(e.target.value))} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Modalidade / Plano</label>
                  <select className="field-select" value={novaEmpPlano} onChange={(e) => setNovaEmpPlano(e.target.value as 'MOVIMENTACAO' | PlanoSaas)}>
                    <option value="MOVIMENTACAO">POR MOVIMENTAÇÃO</option>
                    <option value="START">START</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Status Inicial</label>
                  <select className="field-select" value={novaEmpStatus} onChange={(e) => setNovaEmpStatus(e.target.value as StatusAssinatura)}>
                    <option value="ATIVO">ATIVO (Liberado)</option>
                    <option value="TRIAL">TRIAL</option>
                    <option value="BLOQUEADO">BLOQUEADO</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Válido Até (opcional)</label>
                  <input type="date" className="field-input" value={novaEmpValidoAte} onChange={(e) => setNovaEmpValidoAte(e.target.value)} />
                </div>
              </div>
              <div style={{ borderTop: '1px solid rgba(148,163,184,0.2)', paddingTop: 10, marginTop: 4 }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: '#cbd5e1' }}>Acesso do Usuário Dono</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="field-label">Login Dono *</label>
                    <input className="field-input" required value={novaEmpUser} onChange={(e) => setNovaEmpUser(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">E-mail</label>
                    <input type="email" className="field-input" value={novaEmpEmail} onChange={(e) => setNovaEmpEmail(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Senha Inicial *</label>
                    <input type="password" className="field-input" required minLength={4} value={novaEmpSenha} onChange={(e) => setNovaEmpSenha(e.target.value)} />
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn" onClick={() => setModalNovaEmp(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>Criar Empresa</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR LICENÇA */}
      {empEditando && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 440, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16 }}>Editar Licença — {empEditando.nome}</h3>
              <button type="button" className="btn btn-xs" onClick={() => setEmpEditando(null)}><X size={14} /></button>
            </div>
            <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={handleSalvarLicencaModal}>
              <div>
                <label className="field-label">Plano</label>
                <select className="field-select" value={editPlano} onChange={(e) => setEditPlano(e.target.value as PlanoSaas)}>
                  <option value="START">START</option>
                  <option value="PRO">PRO</option>
                  <option value="ENTERPRISE">ENTERPRISE</option>
                </select>
              </div>
              <div>
                <label className="field-label">Status</label>
                <select className="field-select" value={editStatus} onChange={(e) => setEditStatus(e.target.value as StatusAssinatura)}>
                  <option value="TRIAL">TRIAL</option>
                  <option value="ATIVO">ATIVO</option>
                  <option value="INADIMPLENTE">INADIMPLENTE</option>
                  <option value="BLOQUEADO">BLOQUEADO</option>
                </select>
              </div>
              <div>
                <label className="field-label">Válido Até</label>
                <input type="date" className="field-input" value={editValidoAte} onChange={(e) => setEditValidoAte(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setEmpEditando(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL NOVO USUÁRIO GLOBAL */}
      {modalNovoUsr && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 460, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16 }}>Novo Usuário Global</h3>
              <button type="button" className="btn btn-xs" onClick={() => setModalNovoUsr(false)}><X size={14} /></button>
            </div>
            <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={handleCriarUsuarioGlobal}>
              <div>
                <label className="field-label">Empresa *</label>
                <select className="field-select" value={novoUsrEmpId} onChange={(e) => setNovoUsrEmpId(e.target.value)}>
                  {(dados?.empresas || []).map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Login *</label>
                  <input className="field-input" required value={novoUsrUsername} onChange={(e) => setNovoUsrUsername(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Perfil *</label>
                  <select className="field-select" value={novoUsrPerfil} onChange={(e) => setNovoUsrPerfil(e.target.value as PerfilUsuario)}>
                    <option value="DONO">DONO</option>
                    <option value="GERENTE">GERENTE</option>
                    <option value="VENDEDOR">VENDEDOR</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">Nome *</label>
                <input className="field-input" required value={novoUsrNome} onChange={(e) => setNovoUsrNome(e.target.value)} />
              </div>
              <div>
                <label className="field-label">E-mail</label>
                <input type="email" className="field-input" value={novoUsrEmail} onChange={(e) => setNovoUsrEmail(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Senha *</label>
                <input type="password" className="field-input" required value={novoUsrSenha} onChange={(e) => setNovoUsrSenha(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setModalNovoUsr(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>Criar Usuário</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR USUÁRIO GLOBAL */}
      {usrEditando && (
        <div className="modal-overlay">
          <div className="panel-card" style={{ maxWidth: 460, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16 }}>Editar Usuário — @{usrEditando.username}</h3>
              <button type="button" className="btn btn-xs" onClick={() => setUsrEditando(null)}><X size={14} /></button>
            </div>
            <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={handleSalvarEdicaoUsuario}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">Login</label>
                  <input className="field-input" required value={editUsrUsername} onChange={(e) => setEditUsrUsername(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Perfil</label>
                  <select className="field-select" value={editUsrPerfil} onChange={(e) => setEditUsrPerfil(e.target.value as PerfilUsuario)}>
                    <option value="DONO">DONO</option>
                    <option value="GERENTE">GERENTE</option>
                    <option value="VENDEDOR">VENDEDOR</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">Nome</label>
                <input className="field-input" required value={editUsrNome} onChange={(e) => setEditUsrNome(e.target.value)} />
              </div>
              <div>
                <label className="field-label">E-mail</label>
                <input type="email" className="field-input" value={editUsrEmail} onChange={(e) => setEditUsrEmail(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Redefinir Senha (opcional)</label>
                <input type="password" className="field-input" placeholder="Deixe vazio para manter" value={editUsrSenha} onChange={(e) => setEditUsrSenha(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setUsrEditando(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </>
  );
}
