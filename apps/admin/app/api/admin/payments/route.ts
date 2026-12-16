import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;
    const { adminClient } = auth.ctx;

    const [paymentsRes, bookingsRes, clientsRes] = await Promise.all([
      adminClient.from('payments').select('*').order('created_at', { ascending: false }),
      adminClient.from('bookings').select('id, booking_code, guest_id, host_id, vehicle_id'),
      adminClient.from('clients').select('id, full_name, phone_whatsapp'),
    ]);

    if (paymentsRes.error) {
      return NextResponse.json({ ok: false, error: paymentsRes.error.message }, { status: 500 });
    }

    const bookings = bookingsRes.data ?? [];
    const clients = clientsRes.data ?? [];

    const items = (paymentsRes.data ?? []).map((p) => {
      const b = bookings.find((bk) => bk.id === p.booking_id);
      const guest = clients.find((c) => c.id === p.user_id);
      return {
        ...p,
        booking_code: b?.booking_code ?? 'SIN-CODIGO',
        payer_name: guest?.full_name ?? 'Cliente',
      };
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
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;
    const { adminClient, adminRow } = auth.ctx;

    const body = (await request.json()) as {
      paymentId?: string;
      decision?: 'verified' | 'rejected';
      rejectionReason?: string;
    };

    if (!body.paymentId || (body.decision !== 'verified' && body.decision !== 'rejected')) {
      return NextResponse.json({ ok: false, error: 'Datos o decisión inválida' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const approved = body.decision === 'verified';

    // Guard de idempotencia: solo se pueden aprobar/rechazar pagos pendientes o en revisión
    const { data: paymentRow, error: payErr } = await adminClient
      .from('payments')
      .update({
        status: body.decision,
        verified_by: adminRow.id,
        verified_at: now,
        rejection_reason: approved ? null : body.rejectionReason ?? 'Pago no verificado',
      })
      .eq('id', body.paymentId)
      .in('status', ['pending', 'under_review'])
      .select('booking_id, user_id, amount_usd')
      .maybeSingle();

    if (payErr) {
      return NextResponse.json({ ok: false, error: payErr.message }, { status: 500 });
    }
    if (!paymentRow) {
      return NextResponse.json(
        { ok: false, error: 'Este pago ya fue procesado anteriormente o no existe.' },
        { status: 409 }
      );
    }

    const { data: bookingRow, error: bkErr } = await adminClient
      .from('bookings')
      .update({
        status: approved ? 'confirmed' : 'cancelled',
        cancellation_reason: approved ? null : body.rejectionReason ?? 'Comprobante de pago rechazado',
        updated_at: now,
      })
      .eq('id', paymentRow.booking_id)
      .select(
        'id, booking_code, guest_id, host_id, subtotal_usd, guest_service_fee_usd, host_commission_usd, security_deposit_usd, host_net_payout_usd, total_payable_usd'
      )
      .single();

    if (bkErr) {
      return NextResponse.json({ ok: false, error: bkErr.message }, { status: 500 });
    }

    if (bookingRow) {
      if (approved) {
        const rentalCharge = Math.max(
          0,
          Number(bookingRow.total_payable_usd) - Number(bookingRow.security_deposit_usd)
        );
        const platformFee =
          Number(bookingRow.guest_service_fee_usd) + Number(bookingRow.host_commission_usd);

        await adminClient.from('ledger_entries').insert([
          {
            booking_id: bookingRow.id,
            user_id: bookingRow.guest_id,
            entry_type: 'rental_charge',
            amount_usd: rentalCharge,
            description: `Cobro de alquiler verificado · ${bookingRow.booking_code}`,
            created_by: adminRow.id,
          },
          {
            booking_id: bookingRow.id,
            user_id: bookingRow.guest_id,
            entry_type: 'deposit_hold',
            amount_usd: Number(bookingRow.security_deposit_usd),
            description: `Retención de depósito en custodia · ${bookingRow.booking_code}`,
            created_by: adminRow.id,
          },
          {
            booking_id: bookingRow.id,
            user_id: bookingRow.host_id,
            entry_type: 'host_earning',
            amount_usd: Number(bookingRow.host_net_payout_usd),
            description: `Ingreso neto anfitrión (80%) · ${bookingRow.booking_code}`,
            created_by: adminRow.id,
          },
          {
            booking_id: bookingRow.id,
            user_id: bookingRow.host_id,
            entry_type: 'platform_fee',
            amount_usd: platformFee,
            description: `Comisión y tarifa de servicio RUEDALO · ${bookingRow.booking_code}`,
            created_by: adminRow.id,
          },
        ]);

        await adminClient.from('notifications').insert([
          {
            user_id: bookingRow.guest_id,
            type: 'payment_verified',
            title: `Pago validado · ${bookingRow.booking_code}`,
            body: 'Tu pago fue confirmado. Ya tienes el contacto del anfitrión, el chat activo y puedes coordinar la entrega en Mis Viajes.',
            link_url: '/mis-viajes',
          },
          {
            user_id: bookingRow.host_id,
            type: 'booking_confirmed',
            title: `Nueva reserva confirmada · ${bookingRow.booking_code}`,
            body: 'El pago del conductor fue validado. Entra a Mis Viajes para ver su contacto, abrir el chat e iniciar el formulario de entrega.',
            link_url: '/mis-viajes',
          },
        ]);
      } else {
        await adminClient.from('notifications').insert({
          user_id: bookingRow.guest_id,
          type: 'payment_rejected',
          title: `Pago observado · ${bookingRow.booking_code}`,
          body: body.rejectionReason ?? 'El comprobante no pudo ser validado.',
          link_url: '/mis-viajes',
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
