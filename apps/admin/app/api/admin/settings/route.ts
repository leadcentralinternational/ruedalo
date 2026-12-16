import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';
import type { PlatformSettings } from '@/lib/admin-logic';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const { data, error } = await auth.ctx.adminClient
      .from('system_settings')
      .select('value_json')
      .eq('key', 'platform_settings')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, settings: data?.value_json ?? null });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as { settings?: PlatformSettings };
    if (!body.settings) {
      return NextResponse.json({ ok: false, error: 'Falta settings' }, { status: 400 });
    }

    const { error } = await auth.ctx.adminClient.from('system_settings').upsert(
      {
        key: 'platform_settings',
        value_json: body.settings,
        updated_by: auth.ctx.adminRow.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
