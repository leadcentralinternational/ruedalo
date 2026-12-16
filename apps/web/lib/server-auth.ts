import { cookies } from 'next/headers';
import { createServerSupabaseClient } from '@ruedalo/db';
import type { AuthProvider, UserAccount, UserRole } from '@/lib/auth-verification';

/**
 * Resuelve la sesión autenticada del usuario web en el servidor (SSR)
 * usando las cookies de Supabase refrescadas por middleware.ts.
 * Evita cualquier "flash" de login al hidratar páginas protegidas o el Navbar.
 */
export async function getInitialWebUser(): Promise<UserAccount | null> {
  try {
    const cookieStore = await cookies();
    const supabase = createServerSupabaseClient({
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          try {
            cookieStore.set(name, value, options);
          } catch {
            // Ignorado en Server Components cuando headers ya fueron enviados
          }
        });
      },
    });

    const { data: authData, error } = await supabase.auth.getUser();
    if (error || !authData.user) {
      return null;
    }

    const authUser = authData.user;

    // Las cuentas administrativas no deben hidratarse como clientes del portal público
    const { data: isAdmin } = await supabase.rpc('is_admin');
    if (isAdmin === true) {
      return null;
    }

    const { data: clientRow } = await supabase
      .from('clients')
      .select('full_name, phone_whatsapp, city, user_mode')
      .eq('id', authUser.id)
      .maybeSingle();

    const providerRaw = authUser.app_metadata?.provider;
    const provider: AuthProvider =
      providerRaw === 'google' || providerRaw === 'apple' ? providerRaw : 'email';

    return {
      id: authUser.id,
      fullName:
        clientRow?.full_name ||
        (authUser.user_metadata?.full_name as string | undefined) ||
        (authUser.user_metadata?.name as string | undefined) ||
        authUser.email?.split('@')[0] ||
        'Usuario RUEDALO',
      email: authUser.email ?? '',
      phone:
        clientRow?.phone_whatsapp ||
        (authUser.user_metadata?.phone_whatsapp as string | undefined) ||
        '',
      city: clientRow?.city || 'Caracas',
      role: (clientRow?.user_mode as UserRole | undefined) || 'ambos',
      provider,
      createdAt: authUser.created_at,
    };
  } catch {
    return null;
  }
}
