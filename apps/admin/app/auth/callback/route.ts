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
  const { count, error: countError } = await adminClient
    .from('users')
    .select('id', { count: 'exact', head: true });

  if (countError || count === null) {
    await userClient.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  if (count === 0) {
    // Bootstrap del primer Superadmin cuando no existe ninguno en public.users
    const bootstrapAllowEmail = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
    const userEmail = (data.user.email ?? '').toLowerCase();
    if (bootstrapAllowEmail && userEmail !== bootstrapAllowEmail) {
      await userClient.auth.signOut();
      return NextResponse.redirect(`${origin}/login?error=not_admin`);
    }

    const fullName =
      (data.user.user_metadata?.full_name as string | undefined) ||
      (data.user.user_metadata?.name as string | undefined) ||
      data.user.email?.split('@')[0] ||
      'Superadmin';

    const { error: insertErr } = await adminClient.from('users').insert({
      id: data.user.id,
      email: userEmail,
      full_name: fullName,
      admin_role: 'superadmin',
      is_active: true,
    });

    if (insertErr) {
      await userClient.auth.signOut();
      return NextResponse.redirect(`${origin}/login?error=bootstrap_failed`);
    }

    return NextResponse.redirect(`${origin}/`);
  }

  // Si ya existen administradores, solo permitir acceso a cuentas activas en public.users
  const { data: existingAdmin } = await adminClient
    .from('users')
    .select('id, is_active')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!existingAdmin || !existingAdmin.is_active) {
    await userClient.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=not_admin`);
  }

  return NextResponse.redirect(`${origin}/`);
}
