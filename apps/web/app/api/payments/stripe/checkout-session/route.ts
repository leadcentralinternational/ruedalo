import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';
import {
  PROTECTION_PLANS,
  calculateTripDays,
  calculateTripPricing,
  generateBookingCode,
  type ProtectionPlanId,
} from '@/lib/rental-logic';
import { buildStripeLineItems } from '@/lib/stripe-checkout';
import { getStripeServerClient } from '@/lib/stripe-server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const stripe = getStripeServerClient();
    const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim();
    if (!stripe || !publishableKey) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error:
            'Stripe Embedded Checkout aún no tiene credenciales configuradas en el servidor (STRIPE_SECRET_KEY / NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY).',
        },
        { status: 503 }
      );
    }

    const cookieStore = await cookies();
    const userSupabase = createServerSupabaseClient({
      getAll: () => cookieStore.getAll(),
      setAll: () => { },
    });

    const {
      data: { user },
      error: authErr,
    } = await userSupabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json(
        { ok: false, error: 'Debes iniciar sesión para pagar con Stripe.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      vehicleId?: string;
      startDate?: string;
      endDate?: string;
      protectionPlan?: ProtectionPlanId;
    };

    const vehicleId = body.vehicleId?.trim() ?? '';
    const startDate = body.startDate?.trim() ?? '';
    const endDate = body.endDate?.trim() ?? '';
    const protectionPlan: ProtectionPlanId =
      body.protectionPlan === 'estandar' || body.protectionPlan === 'total'
        ? body.protectionPlan
        : 'basica';

    if (!vehicleId || !startDate || !endDate) {
      return NextResponse.json(
        { ok: false, error: 'Faltan vehículo o fechas de viaje.' },
        { status: 400 }
      );
    }

    const days = calculateTripDays(startDate, endDate);
    if (days <= 0) {
      return NextResponse.json(
        { ok: false, error: 'La fecha de devolución debe ser posterior a la fecha de retiro.' },
        { status: 400 }
      );
    }

    const adminClient = createAdminServiceClient();

    // Validar perfil KYC (Nivel 1 + Nivel 2 aprobados) y estado activo
    const { data: clientProfile } = await adminClient
      .from('clients')
      .select('id, full_name, identity_status, driving_status, is_suspended')
      .eq('id', user.id)
      .maybeSingle();

    if (!clientProfile || clientProfile.is_suspended) {
      return NextResponse.json(
        { ok: false, error: 'Tu cuenta no está habilitada para realizar reservas.' },
        { status: 403 }
      );
    }

    if (
      clientProfile.identity_status !== 'approved' ||
      clientProfile.driving_status !== 'approved'
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Debes tener tu validación de identidad (Nivel 1) y conducción (Nivel 2) aprobadas antes de reservar.',
        },
        { status: 403 }
      );
    }

    // Leer vehículo real desde DB para cálculo autoritativo en servidor
    const { data: vehicle } = await adminClient
      .from('vehicles')
      .select('id, host_id, status, make, model, year, daily_rate_usd, security_deposit_usd')
      .eq('id', vehicleId)
      .maybeSingle();

    if (!vehicle || vehicle.status !== 'approved') {
      return NextResponse.json(
        { ok: false, error: 'El vehículo seleccionado no está disponible para alquiler.' },
        { status: 404 }
      );
    }

    if (vehicle.host_id === user.id) {
      return NextResponse.json(
        { ok: false, error: 'No puedes reservar tu propio vehículo.' },
        { status: 400 }
      );
    }

    const dailyRate = Number(vehicle.daily_rate_usd);
    const depositAmount = Number(vehicle.security_deposit_usd ?? 250);
    const pricing = calculateTripPricing({
      dailyRate,
      days,
      protectionPlan,
      depositAmount,
    });
    const hostCommissionUsd = Math.round(pricing.baseSubtotal * 0.2 * 100) / 100;
    const hostNetPayoutUsd = Math.round((pricing.baseSubtotal - hostCommissionUsd) * 100) / 100;

    const bookingCode = generateBookingCode();
    const vehicleTitle = `${vehicle.make} ${vehicle.model} ${vehicle.year}`.trim();
    const tripRange = `[${startDate}T00:00:00Z,${endDate}T23:59:59Z)`;
    const paymentDeadlineAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    // Crear reserva en estado pending_payment (valida exclusión de fechas + buffer 48h en PostgreSQL)
    const { data: bookingRow, error: bookingErr } = await adminClient
      .from('bookings')
      .insert({
        booking_code: bookingCode,
        vehicle_id: vehicle.id,
        guest_id: user.id,
        host_id: vehicle.host_id,
        trip_range: tripRange,
        status: 'pending_payment',
        days_count: days,
        daily_rate_usd: dailyRate,
        subtotal_usd: pricing.baseSubtotal,
        extras_usd: pricing.protectionTotal,
        guest_service_fee_usd: pricing.serviceFee,
        host_commission_usd: hostCommissionUsd,
        security_deposit_usd: pricing.refundableDeposit,
        total_payable_usd: pricing.totalDueNow,
        host_net_payout_usd: hostNetPayoutUsd,
        payment_deadline_at: paymentDeadlineAt,
      })
      .select('id, booking_code')
      .single();

    if (bookingErr || !bookingRow) {
      const overlap = bookingErr?.message?.includes('no_overlapping_active_bookings');
      return NextResponse.json(
        {
          ok: false,
          error: overlap
            ? 'Este vehículo ya no está disponible en esas fechas (incluye 2 días de seguridad tras la última reserva).'
            : bookingErr?.message ?? 'No se pudo inicializar la reserva.',
        },
        { status: overlap ? 409 : 500 }
      );
    }

    const { data: paymentRow, error: paymentErr } = await adminClient
      .from('payments')
      .insert({
        booking_id: bookingRow.id,
        user_id: user.id,
        method: 'Stripe',
        mode: 'automated_gateway',
        amount_usd: pricing.totalDueNow,
        status: 'pending',
        paid_at_date: new Date().toISOString().slice(0, 10),
        terms_accepted_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (paymentErr || !paymentRow) {
      await adminClient.from('bookings').delete().eq('id', bookingRow.id);
      return NextResponse.json(
        { ok: false, error: paymentErr?.message ?? 'No se pudo registrar el pago pendiente.' },
        { status: 500 }
      );
    }

    const lineItems = buildStripeLineItems({
      vehicleTitle,
      days,
      baseSubtotal: pricing.baseSubtotal,
      protectionLabel: PROTECTION_PLANS[protectionPlan].label,
      protectionTotal: pricing.protectionTotal,
      serviceFee: pricing.serviceFee,
      refundableDeposit: pricing.refundableDeposit,
    });

    const origin =
      request.headers.get('origin')?.replace(/\/+$/, '') ||
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') ||
      process.env.NEXT_PUBLIC_WEB_URL?.replace(/\/+$/, '') ||
      'http://localhost:3000';

    try {
      const session = await stripe.checkout.sessions.create({
        ui_mode: 'embedded_page' as unknown as 'embedded',
        mode: 'payment',
        customer_email: user.email ?? undefined,
        return_url: `${origin}/pagos/stripe/retorno?session_id={CHECKOUT_SESSION_ID}`,
        line_items: lineItems.map((item) => ({
          quantity: item.quantity,
          price_data: {
            currency: 'usd',
            unit_amount: item.unitAmountCents,
            product_data: {
              name: item.name,
              description: item.description,
            },
          },
        })),
        metadata: {
          booking_id: bookingRow.id,
          booking_code: bookingRow.booking_code,
          payment_id: paymentRow.id,
          guest_id: user.id,
          host_id: vehicle.host_id,
          vehicle_id: vehicle.id,
        },
      });

      await adminClient
        .from('payments')
        .update({ provider_tx_id: session.id })
        .eq('id', paymentRow.id);

      return NextResponse.json({
        ok: true,
        configured: true,
        clientSecret: session.client_secret,
        sessionId: session.id,
        bookingId: bookingRow.id,
        bookingCode: bookingRow.booking_code,
        totalDueUsd: pricing.totalDueNow,
      });
    } catch (stripeErr) {
      // Limpieza si Stripe rechaza crear la sesión
      await adminClient.from('payments').delete().eq('id', paymentRow.id);
      await adminClient.from('bookings').delete().eq('id', bookingRow.id);
      throw stripeErr;
    }
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Error creando sesión de Stripe.',
      },
      { status: 500 }
    );
  }
}
