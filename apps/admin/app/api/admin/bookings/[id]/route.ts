import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

type BookingAction = 'start' | 'complete_release' | 'flag_incident' | 'cancel';
type DepositUiStatus = 'En custodia' | 'Reembolsado' | 'Retenido';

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
      action?: BookingAction;
      note?: string;
      depositStatus?: DepositUiStatus;
    };

    const { data: booking, error: fetchErr } = await adminClient
      .from('bookings')
      .select(
        'id, booking_code, guest_id, host_id, status, security_deposit_usd, host_net_payout_usd'
      )
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !booking) {
      return NextResponse.json(
        { ok: false, error: fetchErr?.message ?? 'Reserva no encontrada' },
        { status: 404 }
      );
    }

    const now = new Date().toISOString();
    const depositUsd = Number(booking.security_deposit_usd ?? 0);

    if (body.action) {
      let nextStatus = booking.status;
      let cancellationReason: string | null | undefined;
      let notifTitle = '';
      let notifBody = '';

      if (body.action === 'start') {
        nextStatus = 'in_progress';
        notifTitle = `Viaje iniciado (${booking.booking_code})`;
        notifBody = 'Tu reserva pasó a estado En curso. ¡Buen viaje!';
      } else if (body.action === 'complete_release') {
        nextStatus = 'completed';
        notifTitle = `Viaje completado y depósito liberado (${booking.booking_code})`;
        notifBody =
          'El viaje finalizó conforme y tu depósito en custodia fue marcado para reembolso.';
      } else if (body.action === 'flag_incident') {
        nextStatus = 'disputed';
        notifTitle = `Incidencia abierta en reserva (${booking.booking_code})`;
        notifBody =
          body.note?.trim() ||
          'Se abrió una revisión operativa sobre esta reserva. El depósito permanece retenido temporalmente.';
      } else if (body.action === 'cancel') {
        nextStatus = 'cancelled';
        cancellationReason = body.note?.trim() || 'Cancelada desde el panel administrativo.';
        notifTitle = `Reserva cancelada (${booking.booking_code})`;
        notifBody = cancellationReason;
      } else {
        return NextResponse.json({ ok: false, error: 'Acción inválida' }, { status: 400 });
      }

      const { error: updateErr } = await adminClient
        .from('bookings')
        .update({
          status: nextStatus,
          ...(cancellationReason !== undefined
            ? { cancellation_reason: cancellationReason }
            : {}),
          updated_at: now,
        })
        .eq('id', id);

      if (updateErr) {
        return NextResponse.json({ ok: false, error: updateErr.message }, { status: 500 });
      }

      if (body.action === 'flag_incident') {
        const disputeCode = `DSP-${Date.now().toString().slice(-6)}`;
        await adminClient.from('disputes').insert({
          dispute_code: disputeCode,
          booking_id: booking.id,
          opened_by: booking.host_id,
          opened_by_role: 'host',
          against_user_id: booking.guest_id,
          category: 'other',
          status: 'open',
          claimed_amount_usd: depositUsd,
          retained_deposit_usd: depositUsd,
          description:
            body.note?.trim() || 'Incidencia reportada desde el panel operativo.',
        });
      }

      if (body.action === 'complete_release' && depositUsd > 0) {
        const { data: existingRefund } = await adminClient
          .from('payouts')
          .select('id')
          .eq('booking_id', booking.id)
          .eq('payout_type', 'deposit_refund')
          .eq('status', 'completed')
          .maybeSingle();

        if (!existingRefund) {
          await adminClient.from('payouts').insert({
            booking_id: booking.id,
            recipient_id: booking.guest_id,
            payout_type: 'deposit_refund',
            method: 'Custodia RUEDALO',
            amount_usd: depositUsd,
            reference_code: `DEP-${booking.booking_code}`,
            status: 'completed',
            processed_by: adminRow.id,
            processed_at: now,
          });
          await adminClient.from('ledger_entries').insert({
            booking_id: booking.id,
            user_id: booking.guest_id,
            entry_type: 'deposit_release',
            amount_usd: depositUsd,
            description: `Liberación de depósito al cerrar viaje ${booking.booking_code}`,
            created_by: adminRow.id,
          });
        }
      }

      if (notifTitle) {
        await adminClient.from('notifications').insert([
          {
            user_id: booking.guest_id,
            type: `booking_${body.action}`,
            title: notifTitle,
            body: notifBody,
            link_url: '/mis-viajes',
          },
          {
            user_id: booking.host_id,
            type: `booking_${body.action}`,
            title: notifTitle,
            body: notifBody,
            link_url: '/mis-viajes',
          },
        ]);
      }

      return NextResponse.json({ ok: true, status: nextStatus });
    }

    if (body.depositStatus) {
      if (body.depositStatus === 'Reembolsado' && depositUsd > 0) {
        const { data: existingRefund } = await adminClient
          .from('payouts')
          .select('id')
          .eq('booking_id', booking.id)
          .eq('payout_type', 'deposit_refund')
          .eq('status', 'completed')
          .maybeSingle();

        if (!existingRefund) {
          await adminClient.from('payouts').insert({
            booking_id: booking.id,
            recipient_id: booking.guest_id,
            payout_type: 'deposit_refund',
            method: 'Reembolso manual',
            amount_usd: depositUsd,
            reference_code: `DEP-${Date.now().toString().slice(-6)}`,
            status: 'completed',
            processed_by: adminRow.id,
            processed_at: now,
          });
          await adminClient.from('ledger_entries').insert({
            booking_id: booking.id,
            user_id: booking.guest_id,
            entry_type: 'deposit_release',
            amount_usd: depositUsd,
            description: `Reembolso de depósito de garantía (${booking.booking_code})`,
            created_by: adminRow.id,
          });
        }
        await adminClient.from('notifications').insert({
          user_id: booking.guest_id,
          type: 'deposit_refunded',
          title: `Depósito reembolsado (${booking.booking_code})`,
          body: `Tu depósito en garantía por $${depositUsd} USD fue liberado y reembolsado.`,
          link_url: '/mis-viajes',
        });
      } else if (body.depositStatus === 'Retenido' && depositUsd > 0) {
        const { data: openDispute } = await adminClient
          .from('disputes')
          .select('id')
          .eq('booking_id', booking.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (openDispute) {
          await adminClient
            .from('disputes')
            .update({ retained_deposit_usd: depositUsd, updated_at: now })
            .eq('id', openDispute.id);
        } else {
          await adminClient.from('disputes').insert({
            dispute_code: `DSP-${Date.now().toString().slice(-6)}`,
            booking_id: booking.id,
            opened_by: booking.host_id,
            opened_by_role: 'host',
            against_user_id: booking.guest_id,
            category: 'other',
            status: 'under_review',
            claimed_amount_usd: depositUsd,
            retained_deposit_usd: depositUsd,
            description:
              body.note?.trim() || 'Depósito retenido preventivamente desde Finanzas.',
          });
        }

        await adminClient.from('ledger_entries').insert({
          booking_id: booking.id,
          user_id: booking.guest_id,
          entry_type: 'deposit_retention',
          amount_usd: depositUsd,
          description: `Retención de depósito en garantía (${booking.booking_code})`,
          created_by: adminRow.id,
        });

        await adminClient.from('notifications').insert({
          user_id: booking.guest_id,
          type: 'deposit_retained',
          title: `Depósito retenido (${booking.booking_code})`,
          body:
            body.note?.trim() ||
            `Tu depósito de $${depositUsd} USD fue retenido por revisión de incidencia.`,
          link_url: '/mis-viajes',
        });
      }

      return NextResponse.json({ ok: true, depositStatus: body.depositStatus });
    }

    return NextResponse.json(
      { ok: false, error: 'Sin cambios especificados' },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
