import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerSupabaseClient } from '@ruedalo/db';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/perfil';
  const safeNext = next.startsWith('/') ? next : '/perfil';

  if (code) {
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
            // Ignored when headers already sent
          }
        });
      },
    });

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data: isAdmin } = await supabase.rpc('is_admin');
      if (isAdmin === true) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/ingresar?error=admin_not_allowed`);
      }
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(`${origin}/ingresar?error=auth_callback_failed`);
}
