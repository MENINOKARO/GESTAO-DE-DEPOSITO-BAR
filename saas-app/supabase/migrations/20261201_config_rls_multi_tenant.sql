-- ====================================================================
-- MIGRATION INCREMENTAL: ISOLAMENTO MULTI-TENANT DA TABELA public.config
-- ====================================================================
-- A tabela public.config armazena pares chave/valor sem coluna empresa_id;
-- chaves específicas de cada tenant usam sufixo _<EMPRESA_ID>.
-- Esta migration substitui políticas abertas por isolamento estrito por
-- empresa_id ativo (via sufixo da chave) e lista explícita de chaves públicas.

ALTER TABLE IF EXISTS public.config ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'config'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.config', pol.policyname);
    END LOOP;
END $$;

CREATE POLICY "Tenant config isolation" ON public.config
    FOR ALL
    USING (
        EXISTS (SELECT 1 FROM public.current_session() s WHERE s.perfil = 'ADMIN')
        OR UPPER(chave) IN ('SAAS_MASTER_CONFIG')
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
