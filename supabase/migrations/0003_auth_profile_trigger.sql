-- ==============================================================================
-- Trigger automático: al registrarse un usuario en auth.users (correo o OAuth),
-- crea su perfil en public.profiles (nunca en admin_users).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
  v_avatar text;
  v_phone text;
  v_mode text;
BEGIN
  v_full_name := COALESCE(
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.raw_user_meta_data ->> 'name',
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'Usuario RUEDALO'
  );
  v_avatar := NEW.raw_user_meta_data ->> 'avatar_url';
  v_phone := NEW.raw_user_meta_data ->> 'phone_whatsapp';
  v_mode := COALESCE(NEW.raw_user_meta_data ->> 'user_mode', 'ambos');

  IF v_mode NOT IN ('conductor', 'anfitrion', 'ambos') THEN
    v_mode := 'ambos';
  END IF;

  INSERT INTO public.profiles (id, full_name, avatar_url, phone_whatsapp, user_mode)
  VALUES (NEW.id, v_full_name, v_avatar, v_phone, v_mode)
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Permitir que el usuario autenticado inserte su propio perfil si no existiera
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'Users can insert own profile'
  ) THEN
    CREATE POLICY "Users can insert own profile"
      ON public.profiles FOR INSERT
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;
