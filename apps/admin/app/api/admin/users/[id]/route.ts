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
      isSuspended?: boolean;
      userMode?: 'conductor' | 'anfitrion' | 'ambos';
    };

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body.isSuspended === 'boolean') {
      updatePayload.is_suspended = body.isSuspended;
    }
    if (body.userMode && ['conductor', 'anfitrion', 'ambos'].includes(body.userMode)) {
      updatePayload.user_mode = body.userMode;
    }

    const { error } = await auth.ctx.adminClient
      .from('clients')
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
