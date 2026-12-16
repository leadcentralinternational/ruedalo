import { NextResponse } from 'next/server';
import { createAdminServiceClient } from '@ruedalo/db';

export const dynamic = 'force-dynamic';

/**
 * Cron diario (Vercel Cron) que ejecuta `public.run_daily_maintenance()`:
 * - Sincroniza documentos KYC/KYV vencidos y notifica a clientes/anfitriones.
 * - Expira reservas sin comprobante tras 24 horas.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization')?.trim();

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json(
      { ok: false, error: 'No autorizado para ejecutar cron de mantenimiento.' },
      { status: 401 }
    );
  }

  try {
    const adminClient = createAdminServiceClient();
    const { data, error } = await adminClient.rpc('run_daily_maintenance');
    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, summary: data });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
