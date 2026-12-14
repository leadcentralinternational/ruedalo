import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  createAdminServiceClient,
  createServerSupabaseClient,
  createSignedPrivateUrl,
} from '@ruedalo/db';
import { SUPABASE_PRIVATE_BUCKETS } from '@ruedalo/types';

const ALLOWED_BUCKETS = new Set<string>([
  SUPABASE_PRIVATE_BUCKETS.KYC,
  SUPABASE_PRIVATE_BUCKETS.KYV,
  SUPABASE_PRIVATE_BUCKETS.PAYMENT_RECEIPTS,
  SUPABASE_PRIVATE_BUCKETS.TRIP_INSPECTIONS,
  SUPABASE_PRIVATE_BUCKETS.CONTRACTS,
]);

export async function POST(request: Request) {
  try {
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

    const { data: authData } = await userClient.auth.getUser();
    if (!authData.user) {
      return NextResponse.json({ ok: false, error: 'No autenticado' }, { status: 401 });
    }

    const adminClient = createAdminServiceClient();
    const { data: adminRow } = await adminClient
      .from('users')
      .select('id, is_active')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (!adminRow || !adminRow.is_active) {
      return NextResponse.json(
        { ok: false, error: 'Acceso restringido a administradores (users)' },
        { status: 403 }
      );
    }

    const body = (await request.json()) as { bucket?: string; path?: string };
    if (!body.bucket || !body.path || !ALLOWED_BUCKETS.has(body.bucket)) {
      return NextResponse.json(
        { ok: false, error: 'Bucket o ruta inválida' },
        { status: 400 }
      );
    }

    const { data, error } = await createSignedPrivateUrl(
      adminClient,
      body.bucket,
      body.path,
      60
    );

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { ok: false, error: error?.message ?? 'No se pudo firmar URL' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      signedUrl: data.signedUrl,
      expiresInSeconds: 60,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
