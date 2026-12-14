import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';

export const dynamic = 'force-dynamic';

async function getActiveAdmin() {
  const cookieStore = await cookies();
  const userClient = createServerSupabaseClient({
    getAll() {
      return cookieStore.getAll();
    },
    setAll(cookiesToSet) {
      cookiesToSet.forEach(({ name, value, options }) => {
        try {
          cookieStore.set(name, value, options);
        } catch {
          // Ignored
        }
      });
    },
  });

  const { data: authData } = await userClient.auth.getUser();
  if (!authData.user) return null;

  const adminClient = createAdminServiceClient();
  const { data: adminRow } = await adminClient
    .from('users')
    .select('id, is_active')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (!adminRow || !adminRow.is_active) return null;
  return { adminId: adminRow.id, adminClient };
}

export async function GET() {
  const ctx = await getActiveAdmin();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 403 });
  }

  const [paymentsRes, bookingsRes, clientsRes] = await Promise.all([
    ctx.adminClient.from('payments').select('*').order('created_at', { ascending: false }),
    ctx.adminClient.from('bookings').select('id, booking_code, guest_id, host_id, vehicle_id'),
    ctx.adminClient.from('clients').select('id, full_name, phone_whatsapp'),
  ]);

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
}

export async function POST(request: Request) {
  const ctx = await getActiveAdmin();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 403 });
  }

  const body = (await request.json()) as {
    paymentId?: string;
    decision?: 'verified' | 'rejected';
    rejectionReason?: string;
  };

  if (!body.paymentId || !body.decision) {
    return NextResponse.json({ ok: false, error: 'Datos incompletos' }, { status: 400 });
  }

  const now = new Date().toISOString();
  const approved = body.decision === 'verified';

  const { data: paymentRow, error: payErr } = await ctx.adminClient
    .from('payments')
    .update({
      status: body.decision,
      verified_by: ctx.adminId,
      verified_at: now,
      rejection_reason: approved ? null : body.rejectionReason ?? 'Pago no verificado',
    })
    .eq('id', body.paymentId)
    .select('booking_id, user_id, amount_usd')
    .single();

  if (payErr || !paymentRow) {
    return NextResponse.json({ ok: false, error: payErr?.message ?? 'Error' }, { status: 500 });
  }

  const { data: bookingRow } = await ctx.adminClient
    .from('bookings')
    .update({
      status: approved ? 'confirmed' : 'cancelled',
      updated_at: now,
    })
    .eq('id', paymentRow.booking_id)
    .select('booking_code, guest_id, host_id')
    .single();

  if (bookingRow) {
    if (approved) {
      await ctx.adminClient.from('notifications').insert([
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
      await ctx.adminClient.from('notifications').insert({
        user_id: bookingRow.guest_id,
        type: 'payment_rejected',
        title: `Pago observado · ${bookingRow.booking_code}`,
        body: body.rejectionReason ?? 'El comprobante no pudo ser validado.',
        link_url: '/mis-viajes',
      });
    }
  }

  return NextResponse.json({ ok: true });
}
