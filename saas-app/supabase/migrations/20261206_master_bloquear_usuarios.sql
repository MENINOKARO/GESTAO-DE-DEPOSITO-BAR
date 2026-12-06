-- ====================================================================
-- MIGRATION INCREMENTAL: BLOQUEIO GLOBAL DE USUÁRIOS PELO PERFIL MASTER
-- ====================================================================
-- 1. Atualiza public.current_session() para exigir que o usuário vinculado
--    à sessão esteja ativo (COALESCE(u.ativo, FALSE) = TRUE), invalidando
--    imediatamente qualquer requisição RLS de um usuário bloqueado.
-- 2. Cria policy idempotente em public.sessoes permitindo ao perfil ADMIN
--    (Master) listar e revogar sessões ativas de qualquer usuário do sistema.

CREATE OR REPLACE FUNCTION public.current_session()
RETURNS TABLE (
    usuario_id TEXT,
    empresa_id TEXT,
    grupo_id TEXT,
    perfil TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
    SELECT s.usuario_id, s.empresa_id, s.grupo_id, s.perfil
    FROM public.sessoes s
    JOIN public.usuarios u ON u.id = s.usuario_id
    WHERE s.token = public.get_request_header('x-session-token')
      AND s.expires_at > NOW()
      AND COALESCE(u.ativo, FALSE) = TRUE
    LIMIT 1;
$$;

ALTER TABLE IF EXISTS public.sessoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin gerencia sessoes" ON public.sessoes;
CREATE POLICY "Admin gerencia sessoes" ON public.sessoes
    FOR ALL
    USING (EXISTS (SELECT 1 FROM public.current_session() cs WHERE cs.perfil = 'ADMIN'))
    WITH CHECK (EXISTS (SELECT 1 FROM public.current_session() cs WHERE cs.perfil = 'ADMIN'));
