import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const body = (await request.json()) as {
      status?: 'approved' | 'paused' | 'suspended' | 'pending_review';
      dailyRateUsd?: number;
    };

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.status) {
      updatePayload.status = body.status;
    }
    if (typeof body.dailyRateUsd === 'number') {
      if (!Number.isFinite(body.dailyRateUsd) || body.dailyRateUsd < 10 || body.dailyRateUsd > 1000) {
        return NextResponse.json(
          { ok: false, error: 'Tarifa diaria fuera de rango ($10–$1000).' },
          { status: 400 }
        );
      }
      updatePayload.daily_rate_usd = Math.round(body.dailyRateUsd);
    }

    const { error } = await auth.ctx.adminClient
      .from('vehicles')
      .update(updatePayload)
      .eq('id', id);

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
