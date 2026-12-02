-- Migration: Auth Hardening com pgcrypto (bcrypt + upgrade transparente de SHA-256 legado)
-- Data: 2026-12-02

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. RPC para definir ou alterar senha com hash bcrypt salgado no servidor
CREATE OR REPLACE FUNCTION public.definir_senha_usuario(
    p_usuario_id TEXT,
    p_nova_senha TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_nova_limpa TEXT := TRIM(COALESCE(p_nova_senha, ''));
BEGIN
    IF p_usuario_id IS NULL OR TRIM(p_usuario_id) = '' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'ID do usuário obrigatório.');
    END IF;

    IF LENGTH(v_nova_limpa) < 4 THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'A senha deve ter ao menos 4 caracteres.');
    END IF;

    UPDATE public.usuarios
    SET senha_hash = extensions.crypt(v_nova_limpa, extensions.gen_salt('bf', 10))
    WHERE id = p_usuario_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário não encontrado.');
    END IF;

    RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN OTHERS THEN
    -- Fallback caso pgcrypto esteja instalado no schema public
    UPDATE public.usuarios
    SET senha_hash = crypt(v_nova_limpa, gen_salt('bf', 10))
    WHERE id = p_usuario_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário não encontrado.');
    END IF;

    RETURN jsonb_build_object('ok', true);
END;
$$;

-- 2. RPC de autenticação com bcrypt e upgrade transparente de SHA-256 legado
CREATE OR REPLACE FUNCTION public.autenticar_usuario(
    p_login TEXT,
    p_senha TEXT,
    p_empresa_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_login TEXT := LOWER(TRIM(COALESCE(p_login, '')));
    v_senha TEXT := TRIM(COALESCE(p_senha, ''));
    v_user RECORD;
    v_emp RECORD;
    v_unidades JSONB := '[]'::jsonb;
    v_token TEXT;
    v_target_emp TEXT;
    v_hash_valido BOOLEAN := false;
    v_sha256_legado TEXT;
BEGIN
    IF v_login = '' OR v_senha = '' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Login e senha são obrigatórios.');
    END IF;

    SELECT u.*
    INTO v_user
    FROM public.usuarios u
    WHERE (LOWER(u.username) = v_login OR LOWER(u.email) = v_login)
      AND (p_empresa_id IS NULL OR u.empresa_id = p_empresa_id OR u.perfil = 'ADMIN')
    ORDER BY u.criado_em ASC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário ou senha inválidos.');
    END IF;

    IF NOT COALESCE(v_user.ativo, true) THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário inativo. Contate o administrador.');
    END IF;

    -- Verifica bcrypt ($2a$, $2b$, $2y$) ou SHA-256 legado (64 chars hex)
    IF v_user.senha_hash LIKE '$2%' THEN
        v_hash_valido := (crypt(v_senha, v_user.senha_hash) = v_user.senha_hash);
    ELSE
        v_sha256_legado := encode(digest(v_senha, 'sha256'), 'hex');
        IF LOWER(COALESCE(v_user.senha_hash, '')) = LOWER(v_sha256_legado)
           OR COALESCE(v_user.senha_hash, '') = v_senha THEN
            v_hash_valido := true;
            -- Upgrade transparente para bcrypt salgado
            UPDATE public.usuarios
            SET senha_hash = crypt(v_senha, gen_salt('bf', 10))
            WHERE id = v_user.id;
        END IF;
    END IF;

    IF NOT v_hash_valido THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário ou senha inválidos.');
    END IF;

    v_target_emp := COALESCE(NULLIF(TRIM(p_empresa_id), ''), v_user.empresa_id);

    SELECT e.*
    INTO v_emp
    FROM public.empresas e
    WHERE e.id = v_target_emp
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Empresa vinculada não encontrada.');
    END IF;

    IF v_user.perfil <> 'ADMIN' AND UPPER(COALESCE(v_emp.status_assinatura, 'ATIVA')) IN ('BLOQUEADA', 'CANCELADA', 'SUSPENSA') THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Assinatura da empresa suspensa ou bloqueada.');
    END IF;

    -- Lista unidades acessíveis ao usuário
    IF v_user.perfil = 'ADMIN' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', e.id,
            'nome', e.nome,
            'tipo', e.tipo,
            'grupo_id', e.grupo_id,
            'ativo', e.ativo,
            'status_assinatura', e.status_assinatura
        ) ORDER BY e.nome), '[]'::jsonb)
        INTO v_unidades
        FROM public.empresas e
        WHERE COALESCE(e.ativo, true) = true;
    ELSIF v_user.grupo_id IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', e.id,
            'nome', e.nome,
            'tipo', e.tipo,
            'grupo_id', e.grupo_id,
            'ativo', e.ativo,
            'status_assinatura', e.status_assinatura
        ) ORDER BY e.tipo DESC, e.nome), '[]'::jsonb)
        INTO v_unidades
        FROM public.empresas e
        WHERE e.grupo_id = v_user.grupo_id
          AND COALESCE(e.ativo, true) = true;
    ELSE
        v_unidades := jsonb_build_array(jsonb_build_object(
            'id', v_emp.id,
            'nome', v_emp.nome,
            'tipo', v_emp.tipo,
            'grupo_id', v_emp.grupo_id,
            'ativo', v_emp.ativo,
            'status_assinatura', v_emp.status_assinatura
        ));
    END IF;

    v_token := 'GN360_' || encode(gen_random_bytes(24), 'hex');

    INSERT INTO public.sessoes (token, usuario_id, empresa_id, perfil, expira_em)
    VALUES (v_token, v_user.id, v_emp.id, v_user.perfil, NOW() + INTERVAL '7 days');

    RETURN jsonb_build_object(
        'ok', true,
        'token', v_token,
        'usuario', jsonb_build_object(
            'id', v_user.id,
            'username', v_user.username,
            'nome', v_user.nome,
            'email', v_user.email,
            'perfil', v_user.perfil,
            'empresa_id', v_user.empresa_id,
            'grupo_id', v_user.grupo_id
        ),
        'empresa', to_jsonb(v_emp),
        'unidades', v_unidades
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.definir_senha_usuario(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.autenticar_usuario(TEXT, TEXT, TEXT) TO anon, authenticated;
