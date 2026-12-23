import Stripe from 'stripe';
import { createAdminServiceClient } from '@ruedalo/db';

let stripeSingleton: Stripe | null = null;

export function getStripeServerClient(): Stripe | null {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;
  if (!stripeSingleton) {
    stripeSingleton = new Stripe(secretKey);
  }
  return stripeSingleton;
}

/**
 * Concilia de forma idempotente una Stripe Checkout Session completada y pagada:
 * - Marca el pago como `verified` (solo si sigue en `pending`/`under_review`)
 * - Confirma la reserva (`status = 'confirmed'`)
 * - Inserta asientos contables en `ledger_entries`
 * - Notifica al conductor y al anfitrión
 */
export async function reconcilePaidStripeSession(session: Stripe.Checkout.Session): Promise<{
  reconciled: boolean;
  alreadyProcessed: boolean;
  bookingCode: string | null;
}> {
  const adminClient = createAdminServiceClient();
  const sessionId = session.id;
  const bookingId = session.metadata?.booking_id ?? null;
  const paymentId = session.metadata?.payment_id ?? null;
  const paymentIntentRef =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id ?? sessionId;

  // Buscar el pago por provider_tx_id o por payment_id
  const { data: existingPayment } = await adminClient
    .from('payments')
    .select('id, booking_id, user_id, status, amount_usd')
    .or(
      paymentId
        ? `provider_tx_id.eq.${sessionId},id.eq.${paymentId}`
        : `provider_tx_id.eq.${sessionId}`
    )
    .maybeSingle();

  if (!existingPayment) {
    return {
      reconciled: false,
      alreadyProcessed: false,
      bookingCode: session.metadata?.booking_code ?? null,
    };
  }

  if (existingPayment.status === 'verified') {
    const { data: bk } = await adminClient
      .from('bookings')
      .select('booking_code')
      .eq('id', existingPayment.booking_id)
      .maybeSingle();
    return {
      reconciled: false,
      alreadyProcessed: true,
      bookingCode: bk?.booking_code ?? session.metadata?.booking_code ?? null,
    };
  }

  const now = new Date().toISOString();

  // Guard de idempotencia atómico sobre payments
  const { data: updatedPayment, error: payErr } = await adminClient
    .from('payments')
    .update({
      status: 'verified',
      mode: 'automated_gateway',
      provider_tx_id: sessionId,
      reference_code: paymentIntentRef,
      verified_at: now,
      rejection_reason: null,
    })
    .eq('id', existingPayment.id)
    .in('status', ['pending', 'under_review'])
    .select('id, booking_id, user_id')
    .maybeSingle();

  if (payErr) {
    throw new Error(`Error actualizando pago Stripe: ${payErr.message}`);
  }

  if (!updatedPayment) {
    return {
      reconciled: false,
      alreadyProcessed: true,
      bookingCode: session.metadata?.booking_code ?? null,
    };
  }

  const targetBookingId = bookingId ?? updatedPayment.booking_id;

  const { data: bookingRow, error: bkErr } = await adminClient
    .from('bookings')
    .update({
      status: 'confirmed',
      cancellation_reason: null,
      updated_at: now,
    })
    .eq('id', targetBookingId)
    .select(
      'id, booking_code, guest_id, host_id, subtotal_usd, guest_service_fee_usd, host_commission_usd, security_deposit_usd, host_net_payout_usd, total_payable_usd'
    )
    .single();

  if (bkErr) {
    throw new Error(`Error confirmando reserva Stripe: ${bkErr.message}`);
  }

  if (bookingRow) {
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
        description: `Cobro automático Stripe · ${bookingRow.booking_code}`,
      },
      {
        booking_id: bookingRow.id,
        user_id: bookingRow.guest_id,
        entry_type: 'deposit_hold',
        amount_usd: Number(bookingRow.security_deposit_usd),
        description: `Depósito bajo custodia Stripe · ${bookingRow.booking_code}`,
      },
      {
        booking_id: bookingRow.id,
        user_id: bookingRow.guest_id,
        entry_type: 'platform_fee',
        amount_usd: platformFee,
        description: `Comisión plataforma Stripe · ${bookingRow.booking_code}`,
      },
      {
        booking_id: bookingRow.id,
        user_id: bookingRow.host_id,
        entry_type: 'host_earning',
        amount_usd: Number(bookingRow.host_net_payout_usd),
        description: `Ingreso neto anfitrión Stripe · ${bookingRow.booking_code}`,
      },
    ]);

    await adminClient.from('notifications').insert([
      {
        user_id: bookingRow.guest_id,
        type: 'payment_verified',
        title: `Pago confirmado con Stripe · ${bookingRow.booking_code}`,
        body: 'Tu pago con Stripe fue aprobado al instante. Ya puedes coordinar la entrega del vehículo desde Mis viajes.',
        link_url: '/mis-viajes',
      },
      {
        user_id: bookingRow.host_id,
        type: 'booking_confirmed',
        title: `Reserva pagada y confirmada · ${bookingRow.booking_code}`,
        body: 'El conductor completó el pago con Stripe. Ya tienes el chat habilitado en Mis viajes para coordinar la entrega.',
        link_url: '/mis-viajes',
      },
    ]);
  }

  return {
    reconciled: true,
    alreadyProcessed: false,
    bookingCode: bookingRow?.booking_code ?? session.metadata?.booking_code ?? null,
  };
}

/**
 * Marca como expirada/fallida una sesión Stripe no completada sin afectar reservas ya pagadas.
 */
export async function expireStripeSession(session: Stripe.Checkout.Session): Promise<void> {
  const adminClient = createAdminServiceClient();
  const now = new Date().toISOString();

  const { data: paymentRow } = await adminClient
    .from('payments')
    .update({
      status: 'failed',
      rejection_reason: 'Sesión de Stripe expirada o pago no completado.',
    })
    .eq('provider_tx_id', session.id)
    .eq('status', 'pending')
    .select('booking_id')
    .maybeSingle();

  const targetBookingId = paymentRow?.booking_id ?? session.metadata?.booking_id;
  if (targetBookingId) {
    await adminClient
      .from('bookings')
      .update({
        status: 'expired',
        cancellation_reason: 'Sesión de pago Stripe expirada.',
        updated_at: now,
      })
      .eq('id', targetBookingId)
      .eq('status', 'pending_payment');
  }
}
