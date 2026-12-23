import { createHmac } from 'node:crypto';
import { createAdminServiceClient } from '@ruedalo/db';
import type { BinancePayTransactionItem } from './binance-pay';

export function isBinanceExchangeApiConfigured(): boolean {
  return Boolean(
    process.env.BINANCE_API_KEY?.trim() && process.env.BINANCE_API_SECRET?.trim()
  );
}

/**
 * Consulta el historial reciente de Binance Pay vía Binance Exchange API
 * (`GET /sapi/v1/pay/transactions`) usando las credenciales de solo lectura.
 */
export async function fetchBinancePayTransactions(params?: {
  startTimestamp?: number;
  limit?: number;
}): Promise<BinancePayTransactionItem[]> {
  const apiKey = process.env.BINANCE_API_KEY?.trim();
  const apiSecret = process.env.BINANCE_API_SECRET?.trim();
  if (!apiKey || !apiSecret) {
    throw new Error('Faltan BINANCE_API_KEY / BINANCE_API_SECRET en el servidor.');
  }

  const query = new URLSearchParams();
  query.set('timestamp', String(Date.now()));
  query.set('recvWindow', '10000');
  query.set('limit', String(params?.limit ?? 50));
  if (params?.startTimestamp && params.startTimestamp > 0) {
    query.set('startTimestamp', String(params.startTimestamp));
  }

  const signature = createHmac('sha256', apiSecret).update(query.toString()).digest('hex');
  query.set('signature', signature);

  const response = await fetch(
    `https://api.binance.com/sapi/v1/pay/transactions?${query.toString()}`,
    {
      method: 'GET',
      headers: {
        'X-MBX-APIKEY': apiKey,
      },
      cache: 'no-store',
    }
  );

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Error consultando Binance Pay API (${response.status}): ${text.slice(0, 220)}`);
  }

  const payload = JSON.parse(text) as {
    code?: string;
    message?: string;
    data?: BinancePayTransactionItem[];
  };

  if (payload.code && payload.code !== '000000' && payload.code !== '200') {
    throw new Error(`Binance API respondió error (${payload.code}): ${payload.message ?? 'desconocido'}`);
  }

  return Array.isArray(payload.data) ? payload.data : [];
}

/**
 * Concilia de forma idempotente un pago de reserva confirmado en Binance Pay API:
 * - Actualiza `payments` a `verified` con `provider_tx_id` único
 * - Confirma `bookings` (`status = 'confirmed'`)
 * - Registra los 4 asientos en `ledger_entries`
 * - Notifica al conductor y al anfitrión
 */
export async function reconcileBinancePayment(params: {
  paymentId: string;
  bookingId: string;
  tx: BinancePayTransactionItem;
}): Promise<{ reconciled: boolean; alreadyProcessed: boolean; bookingCode: string | null }> {
  const adminClient = createAdminServiceClient();
  const providerTxId = (params.tx.transactionId || params.tx.orderId || '').trim();
  const referenceCode = (params.tx.orderId || params.tx.transactionId || '').trim();
  const now = new Date().toISOString();

  const { data: updatedPayment, error: payErr } = await adminClient
    .from('payments')
    .update({
      status: 'verified',
      mode: 'automated_gateway',
      provider_tx_id: providerTxId,
      reference_code: referenceCode,
      verified_at: now,
      rejection_reason: null,
    })
    .eq('id', params.paymentId)
    .in('status', ['pending', 'under_review'])
    .select('id, booking_id')
    .maybeSingle();

  if (payErr) {
    throw new Error(`Error actualizando pago Binance: ${payErr.message}`);
  }

  if (!updatedPayment) {
    const { data: bk } = await adminClient
      .from('bookings')
      .select('booking_code')
      .eq('id', params.bookingId)
      .maybeSingle();
    return { reconciled: false, alreadyProcessed: true, bookingCode: bk?.booking_code ?? null };
  }

  const { data: bookingRow, error: bkErr } = await adminClient
    .from('bookings')
    .update({
      status: 'confirmed',
      cancellation_reason: null,
      updated_at: now,
    })
    .eq('id', params.bookingId)
    .select(
      'id, booking_code, guest_id, host_id, subtotal_usd, guest_service_fee_usd, host_commission_usd, security_deposit_usd, host_net_payout_usd, total_payable_usd'
    )
    .single();

  if (bkErr) {
    throw new Error(`Error confirmando reserva Binance: ${bkErr.message}`);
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
        description: `Cobro automático Binance Pay · ${bookingRow.booking_code} (${referenceCode})`,
      },
      {
        booking_id: bookingRow.id,
        user_id: bookingRow.guest_id,
        entry_type: 'deposit_hold',
        amount_usd: Number(bookingRow.security_deposit_usd),
        description: `Depósito bajo custodia Binance Pay · ${bookingRow.booking_code}`,
      },
      {
        booking_id: bookingRow.id,
        user_id: bookingRow.guest_id,
        entry_type: 'platform_fee',
        amount_usd: platformFee,
        description: `Comisión plataforma Binance Pay · ${bookingRow.booking_code}`,
      },
      {
        booking_id: bookingRow.id,
        user_id: bookingRow.host_id,
        entry_type: 'host_earning',
        amount_usd: Number(bookingRow.host_net_payout_usd),
        description: `Ingreso neto anfitrión Binance Pay · ${bookingRow.booking_code}`,
      },
    ]);

    await adminClient.from('notifications').insert([
      {
        user_id: bookingRow.guest_id,
        type: 'payment_verified',
        title: `Pago confirmado en Binance Pay · ${bookingRow.booking_code}`,
        body: 'Verificamos tu transferencia en Binance Pay al instante. Ya puedes coordinar la entrega en Mis viajes.',
        link_url: '/mis-viajes',
      },
      {
        user_id: bookingRow.host_id,
        type: 'booking_confirmed',
        title: `Reserva pagada y confirmada · ${bookingRow.booking_code}`,
        body: 'El pago del conductor en Binance Pay fue confirmado automáticamente. Ya tienes el chat activo en Mis viajes.',
        link_url: '/mis-viajes',
      },
    ]);
  }

  return {
    reconciled: true,
    alreadyProcessed: false,
    bookingCode: bookingRow?.booking_code ?? null,
  };
}
