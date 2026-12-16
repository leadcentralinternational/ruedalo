import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

const VALID_DISPUTE_STATUSES = new Set([
  'open',
  'awaiting_response',
  'under_review',
  'resolved_host_favor',
  'resolved_guest_favor',
  'resolved_split',
  'dismissed',
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveAdmin(['superadmin', 'operator']);
    if (!auth.ok) return auth.response;
    const { adminClient, adminRow } = auth.ctx;
    const { id } = await context.params;

    const body = (await request.json()) as {
      status?: string;
      retainedDepositUsd?: number;
      refundedDepositUsd?: number;
      resolutionNotes?: string;
    };

    if (!body.status || !VALID_DISPUTE_STATUSES.has(body.status)) {
      return NextResponse.json(
        { ok: false, error: 'Estado de disputa inválido' },
        { status: 400 }
      );
    }

    const { data: dispute, error: fetchErr } = await adminClient
      .from('disputes')
      .select('id, dispute_code, booking_id, opened_by, against_user_id')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !dispute) {
      return NextResponse.json(
        { ok: false, error: fetchErr?.message ?? 'Disputa no encontrada' },
        { status: 404 }
      );
    }

    const now = new Date().toISOString();
    const isResolved =
      body.status.startsWith('resolved_') || body.status === 'dismissed';

    const { error: updateErr } = await adminClient
      .from('disputes')
      .update({
        status: body.status,
        ...(body.retainedDepositUsd !== undefined
          ? { retained_deposit_usd: Math.max(0, Number(body.retainedDepositUsd)) }
          : {}),
        ...(body.refundedDepositUsd !== undefined
          ? { refunded_deposit_usd: Math.max(0, Number(body.refundedDepositUsd)) }
          : {}),
        ...(body.resolutionNotes !== undefined
          ? { resolution_notes: body.resolutionNotes.trim() }
          : {}),
        ...(isResolved ? { resolved_by: adminRow.id, resolved_at: now } : {}),
        updated_at: now,
      })
      .eq('id', id);

    if (updateErr) {
      return NextResponse.json({ ok: false, error: updateErr.message }, { status: 500 });
    }

    if (isResolved) {
      await adminClient
        .from('bookings')
        .update({ status: 'closed', updated_at: now })
        .eq('id', dispute.booking_id);

      const retained = Math.max(0, Number(body.retainedDepositUsd ?? 0));
      const refunded = Math.max(0, Number(body.refundedDepositUsd ?? 0));

      const entries: Record<string, unknown>[] = [];
      if (retained > 0) {
        entries.push({
          booking_id: dispute.booking_id,
          user_id: dispute.against_user_id,
          entry_type: 'deposit_retention',
          amount_usd: retained,
          description: `Resolución de disputa ${dispute.dispute_code}: retención de depósito`,
          created_by: adminRow.id,
        });
      }
      if (refunded > 0) {
        entries.push({
          booking_id: dispute.booking_id,
          user_id: dispute.against_user_id,
          entry_type: 'deposit_release',
          amount_usd: refunded,
          description: `Resolución de disputa ${dispute.dispute_code}: reembolso de depósito`,
          created_by: adminRow.id,
        });
      }
      if (entries.length > 0) {
        await adminClient.from('ledger_entries').insert(entries);
      }

      const noteText =
        body.resolutionNotes?.trim() ||
        'La incidencia ha sido resuelta por el equipo de soporte de RUEDALO.';

      await adminClient.from('notifications').insert([
        {
          user_id: dispute.opened_by,
          type: 'dispute_resolved',
          title: `Disputa resuelta (${dispute.dispute_code})`,
          body: noteText,
          link_url: '/mis-viajes',
        },
        {
          user_id: dispute.against_user_id,
          type: 'dispute_resolved',
          title: `Disputa resuelta (${dispute.dispute_code})`,
          body: noteText,
          link_url: '/mis-viajes',
        },
      ]);
    }

    return NextResponse.json({ ok: true, status: body.status });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
