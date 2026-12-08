-- ====================================================================
-- MIGRATION INCREMENTAL: HARDENING DE SEGURANÇA P0 (ONDA 1)
-- ====================================================================
-- 1. public.sessoes RLS: substitui policy FOR ALL por SELECT/DELETE
--    estritos, bloqueando INSERT/UPDATE diretos via PostgREST.
-- 2. RPCs SECURITY DEFINER: exige sessão válida via current_session() em
--    rpc_criar_empresa_pelo_admin, rpc_excluir_empresa_admin e
--    definir_senha_usuario.
-- 3. public.config RLS: remove exposição pública anônima (anon) de
--    SAAS_MASTER_CONFIG (exige sessão autenticada) e expõe apenas campos
--    não-secretos via RPC obter_config_master_publica().

-- --------------------------------------------------------------------
-- 1. public.sessoes — somente SELECT/DELETE via PostgREST
-- --------------------------------------------------------------------
ALTER TABLE IF EXISTS public.sessoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sessoes proprias" ON public.sessoes;
DROP POLICY IF EXISTS "Sessoes proprias select" ON public.sessoes;
DROP POLICY IF EXISTS "Sessoes proprias delete" ON public.sessoes;
DROP POLICY IF EXISTS "Admin gerencia sessoes" ON public.sessoes;
DROP POLICY IF EXISTS "Admin revoga sessoes" ON public.sessoes;

CREATE POLICY "Sessoes proprias select" ON public.sessoes
    FOR SELECT
    USING (token = public.get_request_header('x-session-token'));

CREATE POLICY "Sessoes proprias delete" ON public.sessoes
    FOR DELETE
    USING (token = public.get_request_header('x-session-token'));

CREATE POLICY "Admin gerencia sessoes" ON public.sessoes
    FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.current_session() cs WHERE cs.perfil = 'ADMIN'));

CREATE POLICY "Admin revoga sessoes" ON public.sessoes
    FOR DELETE
    USING (EXISTS (SELECT 1 FROM public.current_session() cs WHERE cs.perfil = 'ADMIN'));

-- --------------------------------------------------------------------
-- 2. RPCs SECURITY DEFINER — validação obrigatória de current_session()
-- --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_criar_empresa_pelo_admin(
  p_empresa_id TEXT,
  p_grupo_id TEXT,
  p_usuario_id TEXT,
  p_nome_empresa TEXT,
  p_dono_nome TEXT,
  p_cnpj TEXT,
  p_telefone TEXT,
  p_cidade TEXT,
  p_plano TEXT,
  p_status_assinatura TEXT,
  p_valido_ate DATE,
  p_username_dono TEXT,
  p_email_dono TEXT,
  p_senha_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess RECORD;
  v_uname TEXT := lower(trim(p_username_dono));
BEGIN
  SELECT * INTO v_sess FROM public.current_session() LIMIT 1;
  IF NOT FOUND OR v_sess.perfil <> 'ADMIN' THEN
    RETURN jsonb_build_object('ok', false, 'msg', 'Acesso negado: apenas o perfil ADMIN pode criar empresas.');
  END IF;

  IF v_uname IN ('admin', 'administrador') THEN
    RETURN jsonb_build_object('ok', false, 'msg', 'Login reservado ao sistema. Escolha outro para o Dono.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.usuarios WHERE lower(username) = v_uname) THEN
    RETURN jsonb_build_object('ok', false, 'msg', 'O login "' || v_uname || '" já está em uso.');
  END IF;

  INSERT INTO public.grupos_empresariais (id, nome)
  VALUES (p_grupo_id, trim(p_nome_empresa))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.empresas (
    id, grupo_id, tipo, nome, dono_nome, cnpj, telefone, cidade,
    chave_pix, drive_folder_id, planilha_espelho_id,
    plano, status_assinatura, valido_ate, setup_concluido
  ) VALUES (
    p_empresa_id, p_grupo_id, 'MATRIZ', trim(p_nome_empresa), COALESCE(NULLIF(trim(p_dono_nome), ''), v_uname),
    COALESCE(trim(p_cnpj), ''), COALESCE(trim(p_telefone), ''), COALESCE(trim(p_cidade), ''),
    '', '', '',
    COALESCE(NULLIF(trim(p_plano), ''), 'PRO'),
    COALESCE(NULLIF(trim(p_status_assinatura), ''), 'ATIVO'),
    p_valido_ate,
    true
  );

  INSERT INTO public.usuarios (
    id, empresa_id, grupo_id, username, nome, email, senha_hash, perfil, ativo
  ) VALUES (
    p_usuario_id, p_empresa_id, p_grupo_id, v_uname, COALESCE(NULLIF(trim(p_dono_nome), ''), v_uname),
    lower(COALESCE(trim(p_email_dono), '')), p_senha_hash, 'DONO', true
  );

  RETURN jsonb_build_object('ok', true, 'empresa_id', p_empresa_id, 'usuario_id', p_usuario_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_excluir_empresa_admin(
  p_empresa_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess RECORD;
BEGIN
  SELECT * INTO v_sess FROM public.current_session() LIMIT 1;
  IF NOT FOUND OR v_sess.perfil <> 'ADMIN' THEN
    RETURN jsonb_build_object('ok', false, 'msg', 'Acesso negado: apenas o perfil ADMIN pode excluir empresas.');
  END IF;

  IF trim(COALESCE(p_empresa_id, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'msg', 'ID da empresa inválido.');
  END IF;

  IF p_empresa_id = 'EMP-MATRIZ-DEFAULT' THEN
    RETURN jsonb_build_object('ok', false, 'msg', 'A empresa matriz padrão do sistema não pode ser excluída.');
  END IF;

  DELETE FROM public.empresas WHERE id = p_empresa_id;
  RETURN jsonb_build_object('ok', true, 'msg', 'Empresa excluída com sucesso.');
END;
$$;

CREATE OR REPLACE FUNCTION public.definir_senha_usuario(
    p_usuario_id TEXT,
    p_nova_senha TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_sess RECORD;
    v_alvo RECORD;
    v_senha TEXT := TRIM(COALESCE(p_nova_senha, ''));
BEGIN
    SELECT * INTO v_sess FROM public.current_session() LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Sessão inválida ou expirada.');
    END IF;

    IF p_usuario_id IS NULL OR TRIM(p_usuario_id) = '' THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário inválido.');
    END IF;

    IF LENGTH(v_senha) < 4 THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'A senha deve ter ao menos 4 caracteres.');
    END IF;

    SELECT id, empresa_id, grupo_id, perfil
    INTO v_alvo
    FROM public.usuarios
    WHERE id = p_usuario_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'erro', 'Usuário não encontrado.');
    END IF;

    IF v_sess.perfil = 'ADMIN'
       OR v_sess.usuario_id = v_alvo.id
       OR (
           v_sess.perfil IN ('DONO', 'GERENTE')
           AND v_alvo.perfil <> 'ADMIN'
           AND (
               v_alvo.empresa_id = v_sess.empresa_id
               OR (v_sess.perfil = 'DONO' AND v_alvo.grupo_id = v_sess.grupo_id)
           )
       )
    THEN
        UPDATE public.usuarios
        SET senha_hash = crypt(v_senha, gen_salt('bf', 10))
        WHERE id = v_alvo.id;

        RETURN jsonb_build_object('ok', true);
    END IF;

    RETURN jsonb_build_object('ok', false, 'erro', 'Sem permissão para alterar a senha deste usuário.');
END;
$$;

-- --------------------------------------------------------------------
-- 3. public.config — remove exposição anônima de SAAS_MASTER_CONFIG
-- --------------------------------------------------------------------
ALTER TABLE IF EXISTS public.config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenant config isolation" ON public.config;
CREATE POLICY "Tenant config isolation" ON public.config
    FOR ALL
    USING (
        EXISTS (SELECT 1 FROM public.current_session() s WHERE s.perfil = 'ADMIN')
        OR (
            UPPER(chave) IN ('SAAS_MASTER_CONFIG')
            AND EXISTS (SELECT 1 FROM public.current_session())
        )
        OR (
            COALESCE(public.current_empresa_id(), '') <> ''
            AND UPPER(chave) LIKE '%\_' || UPPER(public.current_empresa_id()) ESCAPE '\'
        )
        OR (
            COALESCE(public.current_empresa_id(), '') <> ''
            AND UPPER(chave) LIKE 'DELIVERY\_ORIGEM\_%' ESCAPE '\'
            AND EXISTS (
                SELECT 1 FROM public.delivery d
                WHERE d.empresa_id = public.current_empresa_id()
                  AND UPPER(chave) = 'DELIVERY_ORIGEM_' || UPPER(d.id)
            )
        )
        OR (
            public.current_empresa_id() = 'EMP-MATRIZ-DEFAULT'
            AND UPPER(chave) IN (
                'NOME_DEPOSITO',
                'DONO',
                'CNPJ',
                'TELEFONE',
                'CIDADE',
                'CHAVE_PIX',
                'TELEGRAM_BOT_TOKEN',
                'TELEGRAM_DONO_CHAT_ID',
                'TAXA_DELIVERY_PADRAO',
                'LOGO_EMPRESA',
                'DRIVE_URL',
                'SPREADSHEET_URL',
                'WEBAPP_URL',
                'PERMITIR_ESTOQUE_NEGATIVO',
                'AUTO_REFRESH',
                'INTERVALO_REFRESH_MIN',
                'BACKUP_AUTO'
            )
        )
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.current_session() s WHERE s.perfil = 'ADMIN')
        OR (
            COALESCE(public.current_empresa_id(), '') <> ''
            AND UPPER(chave) LIKE '%\_' || UPPER(public.current_empresa_id()) ESCAPE '\'
        )
        OR (
            COALESCE(public.current_empresa_id(), '') <> ''
            AND UPPER(chave) LIKE 'DELIVERY\_ORIGEM\_%' ESCAPE '\'
            AND EXISTS (
                SELECT 1 FROM public.delivery d
                WHERE d.empresa_id = public.current_empresa_id()
                  AND UPPER(chave) = 'DELIVERY_ORIGEM_' || UPPER(d.id)
            )
        )
        OR (
            public.current_empresa_id() = 'EMP-MATRIZ-DEFAULT'
            AND UPPER(chave) IN (
                'NOME_DEPOSITO',
                'DONO',
                'CNPJ',
                'TELEFONE',
                'CIDADE',
                'CHAVE_PIX',
                'TELEGRAM_BOT_TOKEN',
                'TELEGRAM_DONO_CHAT_ID',
                'TAXA_DELIVERY_PADRAO',
                'LOGO_EMPRESA',
                'DRIVE_URL',
                'SPREADSHEET_URL',
                'WEBAPP_URL',
                'PERMITIR_ESTOQUE_NEGATIVO',
                'AUTO_REFRESH',
                'INTERVALO_REFRESH_MIN',
                'BACKUP_AUTO'
            )
        )
    );

-- RPC pública enxuta expondo apenas campos não-secretos (sem chaves/tokens)
CREATE OR REPLACE FUNCTION public.obter_config_master_publica()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_raw TEXT;
    v_json JSONB := '{}'::jsonb;
BEGIN
    SELECT valor INTO v_raw
    FROM public.config
    WHERE chave = 'SAAS_MASTER_CONFIG'
    LIMIT 1;

    IF v_raw IS NOT NULL AND length(trim(v_raw)) > 0 THEN
        BEGIN
            v_json := v_raw::jsonb;
        EXCEPTION WHEN OTHERS THEN
            v_json := '{}'::jsonb;
        END;
    END IF;

    RETURN jsonb_build_object(
        'versao_minima', COALESCE(v_json ->> 'versao_minima', '2.0.0'),
        'link_atualizacao', COALESCE(v_json ->> 'link_atualizacao', ''),
        'whatsapp_suporte', COALESCE(v_json ->> 'whatsapp_suporte', ''),
        'site_empresa_master', COALESCE(v_json ->> 'site_empresa_master', ''),
        'instagram_master', COALESCE(v_json ->> 'instagram_master', ''),
        'facebook_master', COALESCE(v_json ->> 'facebook_master', ''),
        'telegram_master', COALESCE(v_json ->> 'telegram_master', ''),
        'whatsapp_master', COALESCE(v_json ->> 'whatsapp_master', '')
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.obter_config_master_publica() TO anon, authenticated;
