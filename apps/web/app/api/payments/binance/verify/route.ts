import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';
import { findMatchingBinancePayTransaction, parseBinanceConfig } from '@/lib/binance-pay';
import {
  fetchBinancePayTransactions,
  isBinanceExchangeApiConfigured,
  reconcileBinancePayment,
} from '@/lib/binance-server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    if (!isBinanceExchangeApiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error: 'La verificación automática con Binance API no está configurada en el servidor.',
        },
        { status: 503 }
      );
    }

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
        { ok: false, error: 'Debes iniciar sesión para verificar el pago.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      bookingId?: string;
      orderId?: string;
    };

    const bookingId = body.bookingId?.trim() ?? '';
    const providedOrderId = body.orderId?.trim() || null;

    if (!bookingId) {
      return NextResponse.json(
        { ok: false, error: 'Falta bookingId para verificar el pago.' },
        { status: 400 }
      );
    }

    const adminClient = createAdminServiceClient();

    const { data: bookingRow } = await adminClient
      .from('bookings')
      .select('id, booking_code, guest_id, status, total_payable_usd, created_at')
      .eq('id', bookingId)
      .maybeSingle();

    if (!bookingRow || bookingRow.guest_id !== user.id) {
      return NextResponse.json(
        { ok: false, error: 'Reserva no encontrada o no autorizada.' },
        { status: 404 }
      );
    }

    const { data: paymentRow } = await adminClient
      .from('payments')
      .select('id, status, amount_usd, reference_code, provider_tx_id')
      .eq('booking_id', bookingRow.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!paymentRow) {
      return NextResponse.json(
        { ok: false, error: 'No existe un registro de pago pendiente para esta reserva.' },
        { status: 404 }
      );
    }

    if (paymentRow.status === 'verified') {
      return NextResponse.json({
        ok: true,
        confirmed: true,
        alreadyProcessed: true,
        bookingCode: bookingRow.booking_code,
        referenceCode: paymentRow.reference_code ?? paymentRow.provider_tx_id ?? null,
      });
    }

    const [methodRes, usedTxRes] = await Promise.all([
      adminClient
        .from('payment_methods')
        .select('config_json')
        .ilike('name', '%binance%')
        .eq('is_active', true)
        .maybeSingle(),
      adminClient
        .from('payments')
        .select('provider_tx_id, reference_code')
        .not('provider_tx_id', 'is', null)
        .neq('id', paymentRow.id),
    ]);

    const currency = parseBinanceConfig(methodRes.data?.config_json).currency || 'USDT';
    const alreadyUsedTxIds = new Set<string>();
    for (const row of usedTxRes.data ?? []) {
      if (row.provider_tx_id) alreadyUsedTxIds.add(row.provider_tx_id.trim());
      if (row.reference_code) alreadyUsedTxIds.add(row.reference_code.trim());
    }

    const createdMs = new Date(bookingRow.created_at).getTime();
    const startTimestamp = Math.max(0, createdMs - 10 * 60 * 1000);
    const transactions = await fetchBinancePayTransactions({
      startTimestamp,
      limit: 50,
    });

    const matched = findMatchingBinancePayTransaction(transactions, {
      expectedAmount: Number(paymentRow.amount_usd ?? bookingRow.total_payable_usd),
      expectedCurrency: currency,
      bookingCode: bookingRow.booking_code,
      createdAfterMs: createdMs,
      providedOrderId,
      alreadyUsedTxIds,
    });

    if (!matched) {
      return NextResponse.json({
        ok: true,
        confirmed: false,
        bookingCode: bookingRow.booking_code,
        message: `Aún no detectamos un ingreso exacto de ${Number(paymentRow.amount_usd).toFixed(2)} ${currency} en Binance. Si acabas de enviar el pago, espera unos segundos y vuelve a verificar.`,
      });
    }

    const result = await reconcileBinancePayment({
      paymentId: paymentRow.id,
      bookingId: bookingRow.id,
      tx: matched,
    });

    return NextResponse.json({
      ok: true,
      confirmed: true,
      alreadyProcessed: result.alreadyProcessed,
      bookingCode: result.bookingCode ?? bookingRow.booking_code,
      referenceCode: matched.orderId ?? matched.transactionId ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Error verificando el pago en Binance.',
      },
      { status: 500 }
    );
  }
}
