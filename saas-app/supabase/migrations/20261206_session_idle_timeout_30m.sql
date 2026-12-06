-- ====================================================================
-- MIGRATION INCREMENTAL: TIMEOUT DE INATIVIDADE DE 30 MINUTOS NA SESSÃO
-- ====================================================================
-- 1. Reduz o TTL padrão de public.sessoes para 30 minutos.
-- 2. Atualiza autenticar_usuario e rpc_autenticar_usuario para emitir
--    sessões de 30 minutos e limpar sessões expiradas no login.
-- 3. Cria RPC renovar_sessao_atividade(p_token) para sliding window de
--    30 minutos acionada apenas por interação real do usuário.
-- 4. Cria limpar_sessoes_expiradas() e agenda cron a cada 10 minutos.
-- 5. Encurta sessões legadas de 7 dias já abertas para no máximo 30 min.

ALTER TABLE public.sessoes
    ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '30 minutes');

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
    ORDER BY u.created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário ou senha inválidos.');
    END IF;

    IF NOT COALESCE(v_user.ativo, true) THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário inativo. Contate o administrador.');
    END IF;

    IF v_user.senha_hash LIKE '$2%' THEN
        v_hash_valido := (crypt(v_senha, v_user.senha_hash) = v_user.senha_hash);
    ELSE
        v_sha256_legado := encode(digest(v_senha, 'sha256'), 'hex');
        IF LOWER(COALESCE(v_user.senha_hash, '')) = LOWER(v_sha256_legado)
           OR COALESCE(v_user.senha_hash, '') = v_senha THEN
            v_hash_valido := true;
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

    IF v_user.perfil <> 'ADMIN' AND UPPER(COALESCE(v_emp.status_assinatura, 'ATIVO')) = 'BLOQUEADO' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Assinatura da empresa bloqueada. Contate o suporte.');
    END IF;

    IF v_user.perfil = 'ADMIN' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', e.id,
            'nome', e.nome,
            'tipo', e.tipo,
            'grupo_id', e.grupo_id,
            'eh_matriz', (e.tipo = 'MATRIZ'),
            'status_assinatura', e.status_assinatura
        ) ORDER BY e.nome), '[]'::jsonb)
        INTO v_unidades
        FROM public.empresas e;
    ELSIF v_user.grupo_id IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', e.id,
            'nome', e.nome,
            'tipo', e.tipo,
            'grupo_id', e.grupo_id,
            'eh_matriz', (e.tipo = 'MATRIZ'),
            'status_assinatura', e.status_assinatura
        ) ORDER BY e.tipo DESC, e.nome), '[]'::jsonb)
        INTO v_unidades
        FROM public.empresas e
        WHERE e.grupo_id = v_user.grupo_id;
    ELSE
        v_unidades := jsonb_build_array(jsonb_build_object(
            'id', v_emp.id,
            'nome', v_emp.nome,
            'tipo', v_emp.tipo,
            'grupo_id', v_emp.grupo_id,
            'eh_matriz', (v_emp.tipo = 'MATRIZ'),
            'status_assinatura', v_emp.status_assinatura
        ));
    END IF;

    DELETE FROM public.sessoes WHERE expires_at <= NOW();

    v_token := 'GN360_' || encode(gen_random_bytes(24), 'hex');

    INSERT INTO public.sessoes (token, usuario_id, empresa_id, grupo_id, perfil, expires_at)
    VALUES (v_token, v_user.id, v_emp.id, v_emp.grupo_id, v_user.perfil, NOW() + INTERVAL '30 minutes');

    UPDATE public.usuarios
    SET ultimo_acesso = NOW()
    WHERE id = v_user.id;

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

CREATE OR REPLACE FUNCTION public.rpc_autenticar_usuario(
    p_login TEXT,
    p_senha_hash TEXT,
    p_empresa_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_login TEXT := LOWER(TRIM(COALESCE(p_login, '')));
    v_user public.usuarios%ROWTYPE;
    v_emp public.empresas%ROWTYPE;
    v_token TEXT;
    v_unidades JSONB;
BEGIN
    IF v_login = '' OR COALESCE(p_senha_hash, '') = '' THEN
        RETURN jsonb_build_object('ok', false, 'msg', 'Informe usuário e senha.');
    END IF;

    SELECT u.*
    INTO v_user
    FROM public.usuarios u
    WHERE (LOWER(u.username) = v_login OR LOWER(u.email) = v_login)
      AND (p_empresa_id IS NULL OR p_empresa_id = '' OR u.empresa_id = p_empresa_id OR u.perfil = 'ADMIN')
    ORDER BY (u.perfil = 'ADMIN') DESC, u.created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'msg', 'Usuário ou senha incorretos.');
    END IF;

    IF NOT v_user.ativo THEN
        RETURN jsonb_build_object('ok', false, 'msg', 'Este usuário está inativo ou bloqueado.');
    END IF;

    IF v_user.senha_hash <> p_senha_hash THEN
        RETURN jsonb_build_object('ok', false, 'msg', 'Usuário ou senha incorretos.');
    END IF;

    SELECT * INTO v_emp FROM public.empresas WHERE id = v_user.empresa_id LIMIT 1;

    IF v_emp.status_assinatura IN ('BLOQUEADO', 'INADIMPLENTE') AND v_user.perfil <> 'ADMIN' THEN
        RETURN jsonb_build_object(
            'ok', false,
            'msg', 'Assinatura pendente. Regularize o pagamento para liberar o acesso.',
            'status_assinatura', v_emp.status_assinatura
        );
    END IF;

    DELETE FROM public.sessoes WHERE expires_at <= NOW();

    v_token := 'GN360_' || replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);

    INSERT INTO public.sessoes (token, usuario_id, empresa_id, grupo_id, perfil, expires_at)
    VALUES (v_token, v_user.id, v_user.empresa_id, v_user.grupo_id, v_user.perfil, NOW() + INTERVAL '30 minutes');

    UPDATE public.usuarios SET ultimo_acesso = NOW() WHERE id = v_user.id;

    IF v_user.perfil = 'ADMIN' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', e.id, 'nome', e.nome, 'tipo', e.tipo, 'grupo_id', e.grupo_id,
            'plano', e.plano, 'status_assinatura', e.status_assinatura,
            'drive_folder_id', e.drive_folder_id, 'planilha_espelho_id', e.planilha_espelho_id,
            'eh_matriz', (e.tipo = 'MATRIZ')
        ) ORDER BY (e.tipo = 'MATRIZ') DESC, e.created_at ASC), '[]'::JSONB)
        INTO v_unidades
        FROM public.empresas e;
    ELSIF v_user.perfil = 'DONO' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', e.id, 'nome', e.nome, 'tipo', e.tipo, 'grupo_id', e.grupo_id,
            'plano', e.plano, 'status_assinatura', e.status_assinatura,
            'drive_folder_id', e.drive_folder_id, 'planilha_espelho_id', e.planilha_espelho_id,
            'eh_matriz', (e.tipo = 'MATRIZ')
        ) ORDER BY (e.tipo = 'MATRIZ') DESC, e.created_at ASC), '[]'::JSONB)
        INTO v_unidades
        FROM public.empresas e
        WHERE e.grupo_id = v_user.grupo_id;
    ELSE
        v_unidades := jsonb_build_array(jsonb_build_object(
            'id', v_emp.id, 'nome', v_emp.nome, 'tipo', v_emp.tipo, 'grupo_id', v_emp.grupo_id,
            'plano', v_emp.plano, 'status_assinatura', v_emp.status_assinatura,
            'drive_folder_id', v_emp.drive_folder_id, 'planilha_espelho_id', v_emp.planilha_espelho_id,
            'eh_matriz', (v_emp.tipo = 'MATRIZ')
        ));
    END IF;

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

CREATE OR REPLACE FUNCTION public.renovar_sessao_atividade(
    p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_token TEXT := TRIM(COALESCE(p_token, ''));
    v_novo_expira TIMESTAMPTZ := NOW() + INTERVAL '30 minutes';
BEGIN
    IF v_token = '' THEN
        RETURN jsonb_build_object('ok', false, 'expirada', true);
    END IF;

    UPDATE public.sessoes s
    SET expires_at = v_novo_expira
    FROM public.usuarios u
    WHERE s.token = v_token
      AND s.usuario_id = u.id
      AND s.expires_at > NOW()
      AND COALESCE(u.ativo, FALSE) = TRUE;

    IF FOUND THEN
        RETURN jsonb_build_object('ok', true, 'expirada', false, 'expires_at', v_novo_expira);
    END IF;

    DELETE FROM public.sessoes WHERE token = v_token;
    RETURN jsonb_build_object('ok', false, 'expirada', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.autenticar_usuario(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_autenticar_usuario(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.renovar_sessao_atividade(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.limpar_sessoes_expiradas()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_removidas INTEGER := 0;
BEGIN
    DELETE FROM public.sessoes
    WHERE expires_at <= NOW();
    GET DIAGNOSTICS v_removidas = ROW_COUNT;
    RETURN v_removidas;
END;
$$;

REVOKE ALL ON FUNCTION public.limpar_sessoes_expiradas() FROM PUBLIC;

-- Encurta sessões legadas (7 dias) para respeitar a política de 30 minutos
UPDATE public.sessoes
SET expires_at = LEAST(expires_at, NOW() + INTERVAL '30 minutes')
WHERE expires_at > NOW() + INTERVAL '30 minutes';

DO $$
DECLARE
    v_job RECORD;
BEGIN
    BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_cron;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Extensão pg_cron indisponível neste ambiente: %', SQLERRM;
    END;

    IF to_regclass('cron.job') IS NOT NULL THEN
        FOR v_job IN
            SELECT jobid
            FROM cron.job
            WHERE jobname = 'limpar-sessoes-expiradas'
        LOOP
            PERFORM cron.unschedule(v_job.jobid);
        END LOOP;

        PERFORM cron.schedule(
            'limpar-sessoes-expiradas',
            '*/10 * * * *',
            'SELECT public.limpar_sessoes_expiradas();'
        );
    ELSE
        RAISE NOTICE 'Agendamento limpar-sessoes-expiradas ignorado (pg_cron não disponível).';
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Falha não bloqueante ao configurar cron limpar-sessoes-expiradas: %', SQLERRM;
END $$;
