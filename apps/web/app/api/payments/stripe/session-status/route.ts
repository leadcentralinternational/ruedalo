import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@ruedalo/db';
import { mapStripeSessionToUiStatus } from '@/lib/stripe-checkout';
import { getStripeServerClient, reconcilePaidStripeSession } from '@/lib/stripe-server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const stripe = getStripeServerClient();
    if (!stripe) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          error: 'Stripe no está configurado en el servidor.',
        },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('session_id')?.trim();
    if (!sessionId) {
      return NextResponse.json(
        { ok: false, error: 'Falta el parámetro session_id.' },
        { status: 400 }
      );
    }

    const cookieStore = await cookies();
    const userSupabase = createServerSupabaseClient({
      getAll: () => cookieStore.getAll(),
      setAll: () => {},
    });

    const {
      data: { user },
    } = await userSupabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: 'Debes iniciar sesión para consultar esta transacción.' },
        { status: 401 }
      );
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);

    // Verificar pertenencia de la sesión al usuario autenticado
    if (session.metadata?.guest_id && session.metadata.guest_id !== user.id) {
      return NextResponse.json(
        { ok: false, error: 'No autorizado para consultar esta sesión de pago.' },
        { status: 403 }
      );
    }

    const uiStatus = mapStripeSessionToUiStatus(session.status, session.payment_status);

    let bookingCode = session.metadata?.booking_code ?? null;
    if (uiStatus === 'paid') {
      const result = await reconcilePaidStripeSession(session);
      bookingCode = result.bookingCode ?? bookingCode;
    }

    return NextResponse.json({
      ok: true,
      sessionId: session.id,
      status: session.status,
      paymentStatus: session.payment_status,
      uiStatus,
      bookingCode,
      amountTotalUsd:
        typeof session.amount_total === 'number' ? session.amount_total / 100 : null,
      customerEmail: session.customer_details?.email ?? session.customer_email ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Error consultando el estado de Stripe.',
      },
      { status: 500 }
    );
  }
}
