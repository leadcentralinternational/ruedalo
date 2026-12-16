import { NextResponse } from 'next/server';
import { createSignedPrivateUrl } from '@ruedalo/db';
import { SUPABASE_PRIVATE_BUCKETS } from '@ruedalo/types';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

const ALLOWED_BUCKETS = new Set<string>([
  SUPABASE_PRIVATE_BUCKETS.KYC,
  SUPABASE_PRIVATE_BUCKETS.KYV,
  SUPABASE_PRIVATE_BUCKETS.PAYMENT_RECEIPTS,
  SUPABASE_PRIVATE_BUCKETS.TRIP_INSPECTIONS,
  SUPABASE_PRIVATE_BUCKETS.CONTRACTS,
]);

export async function POST(request: Request) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as { bucket?: string; path?: string };
    const cleanPath = body.path?.trim() ?? '';
    if (
      !body.bucket ||
      !cleanPath ||
      !ALLOWED_BUCKETS.has(body.bucket) ||
      cleanPath.startsWith('/') ||
      cleanPath.includes('..') ||
      cleanPath.includes('\\')
    ) {
      return NextResponse.json(
        { ok: false, error: 'Bucket o ruta inválida' },
        { status: 400 }
      );
    }

    const { data, error } = await createSignedPrivateUrl(
      auth.ctx.adminClient,
      body.bucket,
      cleanPath,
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
