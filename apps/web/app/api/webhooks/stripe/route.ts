import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import {
  expireStripeSession,
  getStripeServerClient,
  reconcilePaidStripeSession,
} from '@/lib/stripe-server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const stripe = getStripeServerClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!stripe || !webhookSecret) {
    return NextResponse.json(
      { ok: false, error: 'Webhook Stripe no configurado en el servidor.' },
      { status: 503 }
    );
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json(
      { ok: false, error: 'Falta cabecera stripe-signature.' },
      { status: 400 }
    );
  }

  const rawBody = await request.text();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: `Firma Stripe inválida: ${err instanceof Error ? err.message : 'error'}`,
      },
      { status: 400 }
    );
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status === 'paid') {
          await reconcilePaidStripeSession(session);
        }
        break;
      }
      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed': {
        const session = event.data.object as Stripe.Checkout.Session;
        await expireStripeSession(session);
        break;
      }
      default:
        break;
    }

    return NextResponse.json({ ok: true, received: true });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Error procesando webhook de Stripe.',
      },
      { status: 500 }
    );
  }
}
