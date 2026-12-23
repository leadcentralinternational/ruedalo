import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';
import {
  calculateTripDays,
  calculateTripPricing,
  generateBookingCode,
  type ProtectionPlanId,
} from '@/lib/rental-logic';
import { parseBinanceConfig } from '@/lib/binance-pay';
import { isBinanceExchangeApiConfigured } from '@/lib/binance-server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const userSupabase = createServerSupabaseClient({
      getAll: () => cookieStore.getAll(),
      setAll: () => {},
    });

    const {
      data: { user },
      error: authErr,
    } = await userSupabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json(
        { ok: false, error: 'Debes iniciar sesión para iniciar el pago con Binance Pay.' },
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

    const { data: clientProfile } = await adminClient
      .from('clients')
      .select('id, identity_status, driving_status, is_suspended')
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
            'Debes tener aprobadas tu validación de identidad (Nivel 1) y conducción (Nivel 2) antes de reservar.',
        },
        { status: 403 }
      );
    }

    const [vehicleRes, methodRes] = await Promise.all([
      adminClient
        .from('vehicles')
        .select('id, host_id, status, daily_rate_usd, security_deposit_usd')
        .eq('id', vehicleId)
        .maybeSingle(),
      adminClient
        .from('payment_methods')
        .select('config_json')
        .ilike('name', '%binance%')
        .eq('is_active', true)
        .maybeSingle(),
    ]);

    const vehicle = vehicleRes.data;
    if (!vehicle || vehicle.status !== 'approved') {
      return NextResponse.json(
        { ok: false, error: 'El vehículo seleccionado no está disponible.' },
        { status: 404 }
      );
    }

    if (vehicle.host_id === user.id) {
      return NextResponse.json(
        { ok: false, error: 'No puedes reservar tu propio vehículo.' },
        { status: 400 }
      );
    }

    const binanceConfig = parseBinanceConfig(methodRes.data?.config_json);
    const currency = binanceConfig.currency || 'USDT';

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
    const tripRange = `[${startDate}T00:00:00Z,${endDate}T23:59:59Z)`;
    const paymentDeadlineAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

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
      .select('id, booking_code, created_at')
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
        method: 'Binance Pay',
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

    return NextResponse.json({
      ok: true,
      autoVerifyAvailable: isBinanceExchangeApiConfigured(),
      bookingId: bookingRow.id,
      paymentId: paymentRow.id,
      bookingCode: bookingRow.booking_code,
      daysCount: days,
      tripTotalUsd: pricing.tripTotal,
      refundableDepositUsd: pricing.refundableDeposit,
      totalDueUsd: pricing.totalDueNow,
      currency,
      expiresAt: paymentDeadlineAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Error inicializando pago con Binance Pay.',
      },
      { status: 500 }
    );
  }
}
