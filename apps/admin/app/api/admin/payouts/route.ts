import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await requireActiveAdmin(['superadmin', 'operator']);
    if (!auth.ok) return auth.response;
    const { adminClient, adminRow } = auth.ctx;

    const body = (await request.json()) as {
      bookingId?: string;
      payoutType?: 'host_settlement' | 'deposit_refund' | 'trip_refund';
      referenceCode?: string;
      method?: string;
    };

    if (!body.bookingId) {
      return NextResponse.json(
        { ok: false, error: 'bookingId es obligatorio' },
        { status: 400 }
      );
    }

    const payoutType = body.payoutType ?? 'host_settlement';
    const referenceCode =
      body.referenceCode?.trim() || `LIQ-${Date.now().toString().slice(-6)}`;

    const { data: booking, error: bkErr } = await adminClient
      .from('bookings')
      .select(
        'id, booking_code, host_id, guest_id, host_net_payout_usd, security_deposit_usd, total_payable_usd'
      )
      .eq('id', body.bookingId)
      .maybeSingle();

    if (bkErr || !booking) {
      return NextResponse.json(
        { ok: false, error: bkErr?.message ?? 'Reserva no encontrada' },
        { status: 404 }
      );
    }

    // Idempotencia: evitar liquidar dos veces el mismo tipo de payout
    const { data: existing } = await adminClient
      .from('payouts')
      .select('id, reference_code')
      .eq('booking_id', booking.id)
      .eq('payout_type', payoutType)
      .eq('status', 'completed')
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        {
          ok: false,
          error: `Esta liquidación ya fue registrada (ref. ${existing.reference_code ?? existing.id}).`,
        },
        { status: 409 }
      );
    }

    const recipientId =
      payoutType === 'host_settlement' ? booking.host_id : booking.guest_id;
    const amountUsd =
      payoutType === 'host_settlement'
        ? Number(booking.host_net_payout_usd ?? 0)
        : payoutType === 'deposit_refund'
          ? Number(booking.security_deposit_usd ?? 0)
          : Number(booking.total_payable_usd ?? 0);

    const now = new Date().toISOString();

    const { data: payoutRow, error: payErr } = await adminClient
      .from('payouts')
      .insert({
        booking_id: booking.id,
        recipient_id: recipientId,
        payout_type: payoutType,
        method: body.method?.trim() || 'Transferencia / Zelle',
        amount_usd: amountUsd,
        reference_code: referenceCode,
        status: 'completed',
        processed_by: adminRow.id,
        processed_at: now,
      })
      .select('*')
      .single();

    if (payErr) {
      return NextResponse.json({ ok: false, error: payErr.message }, { status: 500 });
    }

    const ledgerType =
      payoutType === 'host_settlement'
        ? 'host_payout'
        : payoutType === 'deposit_refund'
          ? 'deposit_release'
          : 'refund';

    await adminClient.from('ledger_entries').insert({
      booking_id: booking.id,
      user_id: recipientId,
      entry_type: ledgerType,
      amount_usd: amountUsd,
      description: `Liquidación ${payoutType} (${booking.booking_code}) ref. ${referenceCode}`,
      created_by: adminRow.id,
    });

    await adminClient.from('notifications').insert({
      user_id: recipientId,
      type: `payout_${payoutType}`,
      title:
        payoutType === 'host_settlement'
          ? `Pago liquidado (${booking.booking_code})`
          : `Reembolso completado (${booking.booking_code})`,
      body: `Se procesó tu transferencia por $${amountUsd} USD (ref. ${referenceCode}).`,
      link_url: '/mis-viajes',
    });

    return NextResponse.json({ ok: true, payout: payoutRow });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
