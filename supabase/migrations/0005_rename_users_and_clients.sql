-- ==============================================================================
-- Separación independiente de tablas:
--   public.users   -> Administradores (solo consultada por apps/admin)
--   public.clients -> Usuarios del portal (solo consultada por apps/web y mobile)
-- Se elimina el trigger global sobre auth.users para que cada sistema
-- gestione y consulte exclusivamente su propia tabla.
-- ==============================================================================

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user();

ALTER TABLE IF EXISTS public.admin_users RENAME TO users;
ALTER TABLE IF EXISTS public.profiles RENAME TO clients;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = auth.uid() AND is_active = true
  );
$$;

-- Permitir que un usuario autenticado consulte su propia fila en public.users (para login admin)
DROP POLICY IF EXISTS "Admins can view admin_users" ON public.users;
CREATE POLICY "Users can view own admin row or admins view all"
  ON public.users FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

GRANT SELECT ON public.users TO authenticated;
GRANT ALL ON public.users TO service_role;

GRANT SELECT, INSERT, UPDATE ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
