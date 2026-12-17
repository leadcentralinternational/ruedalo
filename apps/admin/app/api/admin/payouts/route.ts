import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;
    const { adminClient } = auth.ctx;

    const [payoutsRes, bookingsRes, vehiclesRes, clientsRes] = await Promise.all([
      adminClient
        .from('payouts')
        .select('*')
        .eq('payout_type', 'host_settlement')
        .order('created_at', { ascending: false }),
      adminClient
        .from('bookings')
        .select(
          'id, booking_code, vehicle_id, host_id, status, total_payable_usd, security_deposit_usd, host_net_payout_usd, days_count'
        ),
      adminClient.from('vehicles').select('id, make, model, year, plate'),
      adminClient
        .from('clients')
        .select('id, first_name, last_name, full_name, phone_whatsapp, payout_method_json'),
    ]);

    if (payoutsRes.error) {
      return NextResponse.json(
        { ok: false, error: payoutsRes.error.message },
        { status: 500 }
      );
    }

    const bookingMap = new Map((bookingsRes.data ?? []).map((b) => [b.id, b]));
    const vehicleMap = new Map((vehiclesRes.data ?? []).map((v) => [v.id, v]));
    const clientMap = new Map((clientsRes.data ?? []).map((c) => [c.id, c]));

    const items = (payoutsRes.data ?? [])
      .map((po) => {
        const bk = bookingMap.get(po.booking_id);
        const veh = bk ? vehicleMap.get(bk.vehicle_id) : undefined;
        const host = clientMap.get(po.recipient_id);
        const hostName =
          [host?.first_name, host?.last_name].filter(Boolean).join(' ').trim() ||
          host?.full_name ||
          'Anfitrión';
        const depositUsd = Number(bk?.security_deposit_usd ?? 0);
        const totalPayableUsd = Number(bk?.total_payable_usd ?? 0);
        const tripTotalUsd = Math.max(0, totalPayableUsd - depositUsd);

        return {
          id: po.id,
          booking_id: po.booking_id,
          booking_code: bk?.booking_code ?? po.booking_id.slice(0, 8),
          booking_status: bk?.status ?? 'completed',
          payout_type: po.payout_type,
          status: po.status,
          method: po.method,
          amount_usd: Number(po.amount_usd ?? bk?.host_net_payout_usd ?? 0),
          trip_total_usd: tripTotalUsd,
          reference_code: po.reference_code ?? null,
          created_at: po.created_at,
          processed_at: po.processed_at ?? null,
          vehicle_title: veh ? `${veh.make} ${veh.model} (${veh.year})` : 'Vehículo',
          vehicle_plate: veh?.plate ?? '—',
          host_id: po.recipient_id,
          host_name: hostName,
          host_phone: host?.phone_whatsapp ?? null,
          host_payout_method: host?.payout_method_json ?? null,
        };
      })
      .sort((a, b) => {
        const rank = (s: string) => (s === 'pending' || s === 'processing' ? 0 : 1);
        const diff = rank(a.status) - rank(b.status);
        if (diff !== 0) return diff;
        return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
      });

    return NextResponse.json({ ok: true, items });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}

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
    const { data: existingRows } = await adminClient
      .from('payouts')
      .select('id, status, reference_code')
      .eq('booking_id', booking.id)
      .eq('payout_type', payoutType);

    const completedRow = (existingRows ?? []).find((r) => r.status === 'completed');
    if (completedRow) {
      return NextResponse.json(
        {
          ok: false,
          error: `Esta liquidación ya fue registrada (ref. ${completedRow.reference_code ?? completedRow.id}).`,
        },
        { status: 409 }
      );
    }

    const pendingRow = (existingRows ?? []).find(
      (r) => r.status === 'pending' || r.status === 'processing'
    );

    const recipientId =
      payoutType === 'host_settlement' ? booking.host_id : booking.guest_id;
    const amountUsd =
      payoutType === 'host_settlement'
        ? Number(booking.host_net_payout_usd ?? 0)
        : payoutType === 'deposit_refund'
          ? Number(booking.security_deposit_usd ?? 0)
          : Number(booking.total_payable_usd ?? 0);

    let resolvedMethod = body.method?.trim() || '';
    if (!resolvedMethod && payoutType === 'host_settlement') {
      const { data: hostClient } = await adminClient
        .from('clients')
        .select('payout_method_json')
        .eq('id', recipientId)
        .maybeSingle();
      const configured = hostClient?.payout_method_json as { method_name?: string } | null;
      if (configured?.method_name) {
        resolvedMethod = configured.method_name;
      }
    }
    if (!resolvedMethod) resolvedMethod = 'Transferencia / Zelle';

    const now = new Date().toISOString();

    const { data: payoutRow, error: payErr } = pendingRow
      ? await adminClient
          .from('payouts')
          .update({
            method: resolvedMethod,
            amount_usd: amountUsd,
            reference_code: referenceCode,
            status: 'completed',
            processed_by: adminRow.id,
            processed_at: now,
          })
          .eq('id', pendingRow.id)
          .select('*')
          .single()
      : await adminClient
          .from('payouts')
          .insert({
            booking_id: booking.id,
            recipient_id: recipientId,
            payout_type: payoutType,
            method: resolvedMethod,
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
