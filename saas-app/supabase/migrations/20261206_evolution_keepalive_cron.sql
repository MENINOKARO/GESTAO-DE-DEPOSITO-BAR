-- ====================================================================
-- MIGRATION INCREMENTAL: KEEP-ALIVE SERVER-SIDE DA EVOLUTION API
-- ====================================================================
-- Mantém o servidor Evolution API acordado (evitando spin-down de 15 min
-- no Render Free) via pg_cron + pg_net a cada 10 minutos, independente
-- de haver navegador ou aplicativo aberto.
-- Totalmente idempotente e seguro caso pg_cron / pg_net não estejam
-- habilitados no projeto Supabase.

CREATE OR REPLACE FUNCTION public.ping_evolution_keepalive()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_master_raw TEXT;
    v_master_url TEXT;
    v_evo_url TEXT;
    v_rec RECORD;
BEGIN
    -- 1. Lê evolution_api_url de SAAS_MASTER_CONFIG
    SELECT valor INTO v_master_raw
    FROM public.config
    WHERE chave = 'SAAS_MASTER_CONFIG'
    LIMIT 1;

    IF v_master_raw IS NOT NULL AND length(trim(v_master_raw)) > 0 THEN
        BEGIN
            v_master_url := trim(COALESCE((v_master_raw::jsonb) ->> 'evolution_api_url', ''));
        EXCEPTION WHEN OTHERS THEN
            v_master_url := '';
        END;

        IF v_master_url ~* '^https?://' THEN
            BEGIN
                PERFORM net.http_get(url := rtrim(v_master_url, '/') || '/');
            EXCEPTION WHEN OTHERS THEN
                RAISE NOTICE 'ping_evolution_keepalive master skipped: %', SQLERRM;
            END;
        END IF;
    END IF;

    -- 2. Pinga URLs dedicadas de empresas (EVO_CFG_*) distintas da URL master
    FOR v_rec IN
        SELECT valor
        FROM public.config
        WHERE chave LIKE 'EVO\_CFG\_%' ESCAPE '\'
    LOOP
        BEGIN
            v_evo_url := trim(COALESCE((v_rec.valor::jsonb) ->> 'url', ''));
        EXCEPTION WHEN OTHERS THEN
            v_evo_url := '';
        END;

        IF v_evo_url ~* '^https?://' AND rtrim(v_evo_url, '/') <> rtrim(COALESCE(v_master_url, ''), '/') THEN
            BEGIN
                PERFORM net.http_get(url := rtrim(v_evo_url, '/') || '/');
            EXCEPTION WHEN OTHERS THEN
                RAISE NOTICE 'ping_evolution_keepalive tenant skipped: %', SQLERRM;
            END;
        END IF;
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.ping_evolution_keepalive() FROM PUBLIC;

DO $$
DECLARE
    v_job RECORD;
BEGIN
    BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_cron;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Extensão pg_cron indisponível neste ambiente: %', SQLERRM;
    END;

    BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_net;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Extensão pg_net indisponível neste ambiente: %', SQLERRM;
    END;

    IF to_regclass('cron.job') IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'net'
              AND p.proname = 'http_get'
        )
    THEN
        FOR v_job IN
            SELECT jobid
            FROM cron.job
            WHERE jobname = 'evolution-api-keepalive'
        LOOP
            PERFORM cron.unschedule(v_job.jobid);
        END LOOP;

        PERFORM cron.schedule(
            'evolution-api-keepalive',
            '*/10 * * * *',
            'SELECT public.ping_evolution_keepalive();'
        );
    ELSE
        RAISE NOTICE 'Agendamento evolution-api-keepalive ignorado (pg_cron ou pg_net não disponível).';
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Falha não bloqueante ao configurar cron evolution-api-keepalive: %', SQLERRM;
END $$;
