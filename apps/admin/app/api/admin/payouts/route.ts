import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

interface HostPayoutAccountJson {
  payment_method_id?: string;
  method_name?: string;
  fields?: { label: string; value: string }[];
  updated_at?: string;
}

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
          'id, booking_code, vehicle_id, host_id, status, total_payable_usd, security_deposit_usd, host_net_payout_usd, days_count, created_at'
        )
        .order('created_at', { ascending: false }),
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

    const rawPayouts = payoutsRes.data ?? [];
    const rawBookings = bookingsRes.data ?? [];
    const bookingMap = new Map(rawBookings.map((b) => [b.id, b]));
    const vehicleMap = new Map((vehiclesRes.data ?? []).map((v) => [v.id, v]));
    const clientMap = new Map((clientsRes.data ?? []).map((c) => [c.id, c]));

    const bookingIdsWithPayout = new Set(rawPayouts.map((po) => po.booking_id));

    const formatHostName = (host: { first_name?: string | null; last_name?: string | null; full_name?: string | null } | undefined) =>
      [host?.first_name, host?.last_name].filter(Boolean).join(' ').trim() ||
      host?.full_name ||
      'Anfitrión';

    // 1. Órdenes reales registradas en public.payouts (pending creadas automáticamente al completar + completed liquidadas)
    const persistedItems = rawPayouts.map((po) => {
      const bk = bookingMap.get(po.booking_id);
      const veh = bk ? vehicleMap.get(bk.vehicle_id) : undefined;
      const host = clientMap.get(po.recipient_id);
      const depositUsd = Number(bk?.security_deposit_usd ?? 0);
      const totalPayableUsd = Number(bk?.total_payable_usd ?? 0);
      const tripTotalUsd = Math.max(0, totalPayableUsd - depositUsd);
      const liveHostAccount = (host?.payout_method_json ?? null) as HostPayoutAccountJson | null;
      const snapshotAccount = (po.recipient_account_json ?? null) as HostPayoutAccountJson | null;

      return {
        id: po.id,
        booking_id: po.booking_id,
        booking_code: bk?.booking_code ?? po.booking_id.slice(0, 8),
        booking_status: bk?.status ?? 'completed',
        payout_type: po.payout_type,
        status: po.status as 'pending' | 'processing' | 'completed' | 'failed',
        is_virtual_order: false,
        method: po.method,
        amount_usd: Number(po.amount_usd ?? bk?.host_net_payout_usd ?? 0),
        trip_total_usd: tripTotalUsd,
        reference_code: po.reference_code ?? null,
        created_at: po.created_at,
        processed_at: po.processed_at ?? null,
        vehicle_title: veh ? `${veh.make} ${veh.model} (${veh.year})` : 'Vehículo',
        vehicle_plate: veh?.plate ?? '—',
        host_id: po.recipient_id,
        host_name: formatHostName(host),
        host_phone: host?.phone_whatsapp ?? null,
        host_payout_method: liveHostAccount ?? snapshotAccount,
        paid_account:
          po.status === 'completed'
            ? (snapshotAccount ?? liveHostAccount)
            : (liveHostAccount ?? snapshotAccount),
      };
    });

    // 2. Reservas pagadas/activas/completadas sin fila aún en payouts -> visibles en Pendientes para pagar viendo primero su método de cobro
    const unqueuedPendingItems = rawBookings
      .filter(
        (bk) =>
          !bookingIdsWithPayout.has(bk.id) &&
          ['confirmed', 'in_progress', 'completed', 'closed'].includes(bk.status)
      )
      .map((bk) => {
        const veh = vehicleMap.get(bk.vehicle_id);
        const host = clientMap.get(bk.host_id);
        const depositUsd = Number(bk.security_deposit_usd ?? 0);
        const totalPayableUsd = Number(bk.total_payable_usd ?? 0);
        const tripTotalUsd = Math.max(0, totalPayableUsd - depositUsd);
        const liveHostAccount = (host?.payout_method_json ?? null) as HostPayoutAccountJson | null;

        return {
          id: `pending-booking-${bk.id}`,
          booking_id: bk.id,
          booking_code: bk.booking_code,
          booking_status: bk.status,
          payout_type: 'host_settlement',
          status: 'pending' as const,
          is_virtual_order: true,
          method: liveHostAccount?.method_name || 'Por confirmar',
          amount_usd: Number(bk.host_net_payout_usd ?? 0),
          trip_total_usd: tripTotalUsd,
          reference_code: null,
          created_at: bk.created_at,
          processed_at: null,
          vehicle_title: veh ? `${veh.make} ${veh.model} (${veh.year})` : 'Vehículo',
          vehicle_plate: veh?.plate ?? '—',
          host_id: bk.host_id,
          host_name: formatHostName(host),
          host_phone: host?.phone_whatsapp ?? null,
          host_payout_method: liveHostAccount,
          paid_account: liveHostAccount,
        };
      });

    const items = [...persistedItems, ...unqueuedPendingItems].sort((a, b) => {
      const rank = (s: string) => (s === 'pending' || s === 'processing' ? 0 : 1);
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      // Within pending, completed trips first (ready to settle)
      if (rank(a.status) === 0) {
        const bkRank = (st: string) => (st === 'completed' || st === 'closed' ? 0 : 1);
        const bkDiff = bkRank(a.booking_status) - bkRank(b.booking_status);
        if (bkDiff !== 0) return bkDiff;
      }
      return String(b.processed_at ?? b.created_at ?? '').localeCompare(
        String(a.processed_at ?? a.created_at ?? '')
      );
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

    let hostAccount: HostPayoutAccountJson | null = null;
    if (payoutType === 'host_settlement') {
      const { data: hostClient } = await adminClient
        .from('clients')
        .select('payout_method_json')
        .eq('id', recipientId)
        .maybeSingle();
      hostAccount = (hostClient?.payout_method_json ?? null) as HostPayoutAccountJson | null;
    }

    const resolvedMethod =
      body.method?.trim() || hostAccount?.method_name?.trim() || 'Transferencia / Zelle';

    const recipientAccountSnapshot: HostPayoutAccountJson | null =
      payoutType === 'host_settlement'
        ? hostAccount &&
          hostAccount.method_name?.trim().toLowerCase() === resolvedMethod.toLowerCase()
          ? hostAccount
          : hostAccount
            ? { ...hostAccount, method_name: resolvedMethod }
            : { method_name: resolvedMethod, fields: [] }
        : null;

    const now = new Date().toISOString();

    const { data: payoutRow, error: payErr } = pendingRow
      ? await adminClient
          .from('payouts')
          .update({
            method: resolvedMethod,
            amount_usd: amountUsd,
            reference_code: referenceCode,
            status: 'completed',
            recipient_account_json: recipientAccountSnapshot as unknown as import('@ruedalo/db').Json,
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
            recipient_account_json: recipientAccountSnapshot as unknown as import('@ruedalo/db').Json,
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
      description: `Liquidación ${payoutType} (${booking.booking_code}) vía ${resolvedMethod} ref. ${referenceCode}`,
      created_by: adminRow.id,
    });

    await adminClient.from('notifications').insert({
      user_id: recipientId,
      type: `payout_${payoutType}`,
      title:
        payoutType === 'host_settlement'
          ? `Pago liquidado (${booking.booking_code})`
          : `Reembolso completado (${booking.booking_code})`,
      body: `Se procesó tu transferencia por $${amountUsd} USD vía ${resolvedMethod} (ref. ${referenceCode}).`,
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
