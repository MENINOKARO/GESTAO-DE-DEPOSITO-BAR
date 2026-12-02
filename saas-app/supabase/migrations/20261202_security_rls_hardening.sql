-- ====================================================================
-- MIGRATION: BLINDAGEM RLS, ÍNDICE DE SESSÕES E RPCS DE SESSÃO SEGURAS
-- ====================================================================
-- Idempotente e alinhada ao schema_saas_v2.sql e 20261202_auth_bcrypt_pgcrypto.sql.

-- 1. Garante ENABLE ROW LEVEL SECURITY em todas as tabelas do schema_saas_v2.sql (+ config legado)
ALTER TABLE IF EXISTS public.grupos_empresariais ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.caixa ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.comandas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.comanda_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.delivery_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.contas_a_pagar ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.contas_a_receber ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.compras ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.auditoria_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.arquivos_sync ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.config ENABLE ROW LEVEL SECURITY;

-- 2. Garante índice em public.sessoes(expires_at) para expiração/limpeza eficiente
CREATE INDEX IF NOT EXISTS idx_sessoes_expires ON public.sessoes (expires_at);

-- 3. RPC segura para revogação explícita de sessão (logout)
CREATE OR REPLACE FUNCTION public.revogar_sessao_usuario(
    p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_token TEXT := TRIM(COALESCE(p_token, ''));
BEGIN
    IF v_token = '' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Token de sessão obrigatório.');
    END IF;

    DELETE FROM public.sessoes
    WHERE token = v_token;

    RETURN jsonb_build_object('ok', true, 'revogada', FOUND);
END;
$$;

-- 4. RPC segura para validação de sessão ativa (expiração, usuário ativo e assinatura não bloqueada)
CREATE OR REPLACE FUNCTION public.validar_sessao_ativa(
    p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_token TEXT := TRIM(COALESCE(p_token, ''));
    v_reg RECORD;
BEGIN
    IF v_token = '' THEN
        RETURN jsonb_build_object('ok', false, 'valida', false, 'erro', 'Token de sessão obrigatório.');
    END IF;

    SELECT
        s.token,
        s.usuario_id,
        s.empresa_id,
        s.grupo_id,
        s.perfil,
        s.expires_at,
        u.ativo AS usuario_ativo,
        e.status_assinatura
    INTO v_reg
    FROM public.sessoes s
    JOIN public.usuarios u ON u.id = s.usuario_id
    JOIN public.empresas e ON e.id = s.empresa_id
    WHERE s.token = v_token
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'valida', false, 'erro', 'Sessão não encontrada.');
    END IF;

    IF v_reg.expires_at <= NOW() THEN
        DELETE FROM public.sessoes WHERE token = v_token;
        RETURN jsonb_build_object('ok', false, 'valida', false, 'erro', 'Sessão expirada.');
    END IF;

    IF NOT COALESCE(v_reg.usuario_ativo, false) THEN
        RETURN jsonb_build_object('ok', false, 'valida', false, 'erro', 'Usuário inativo.');
    END IF;

    IF v_reg.perfil <> 'ADMIN' AND UPPER(COALESCE(v_reg.status_assinatura, 'ATIVO')) = 'BLOQUEADO' THEN
        RETURN jsonb_build_object('ok', false, 'valida', false, 'erro', 'Assinatura da empresa bloqueada.');
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'valida', true,
        'sessao', jsonb_build_object(
            'usuario_id', v_reg.usuario_id,
            'empresa_id', v_reg.empresa_id,
            'grupo_id', v_reg.grupo_id,
            'perfil', v_reg.perfil,
            'expires_at', v_reg.expires_at
        )
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.revogar_sessao_usuario(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_sessao_ativa(TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
