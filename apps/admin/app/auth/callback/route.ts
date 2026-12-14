import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const cookieStore = await cookies();
  const userClient = createServerSupabaseClient({
    getAll() {
      return cookieStore.getAll();
    },
    setAll(cookiesToSet) {
      cookiesToSet.forEach(({ name, value, options }) => {
        try {
          cookieStore.set(name, value, options);
        } catch {
          // Ignored
        }
      });
    },
  });

  const { data, error } = await userClient.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  const adminClient = createAdminServiceClient();
  const { count } = await adminClient
    .from('admin_users')
    .select('id', { count: 'exact', head: true });

  if ((count ?? 0) === 0) {
    // Bootstrap del primer Superadmin cuando no existe ninguno en la DB
    const fullName =
      (data.user.user_metadata?.full_name as string | undefined) ||
      (data.user.user_metadata?.name as string | undefined) ||
      data.user.email?.split('@')[0] ||
      'Superadmin';

    const { error: insertErr } = await adminClient.from('admin_users').insert({
      id: data.user.id,
      email: (data.user.email ?? '').toLowerCase(),
      full_name: fullName,
      admin_role: 'superadmin',
      is_active: true,
    });

    if (insertErr) {
      await userClient.auth.signOut();
      return NextResponse.redirect(`${origin}/login?error=bootstrap_failed`);
    }

    // Asegurar que el usuario admin no exista como usuario público en profiles
    await adminClient.from('profiles').delete().eq('id', data.user.id);

    return NextResponse.redirect(`${origin}/`);
  }

  // Si ya existen administradores, solo permitir acceso a cuentas activas en admin_users
  const { data: existingAdmin } = await adminClient
    .from('admin_users')
    .select('id, is_active')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!existingAdmin || !existingAdmin.is_active) {
    await userClient.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=not_admin`);
  }

  return NextResponse.redirect(`${origin}/`);
}
