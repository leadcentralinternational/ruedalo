'use client';

import { useCallback, useMemo, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from '@stripe/react-stripe-js';
import { CreditCard, Lock, AlertCircle, RotateCcw } from 'lucide-react';
import type { ProtectionPlanId } from '@/lib/rental-logic';

interface StripeEmbeddedCheckoutPanelProps {
  vehicleId: string;
  startDate: string;
  endDate: string;
  protectionPlan: ProtectionPlanId;
  totalDueUsd: number;
  termsAccepted: boolean;
  onRequireTerms: () => void;
}

export default function StripeEmbeddedCheckoutPanel({
  vehicleId,
  startDate,
  endDate,
  protectionPlan,
  totalDueUsd,
  termsAccepted,
  onRequireTerms,
}: StripeEmbeddedCheckoutPanelProps) {
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? '';
  const stripePromise = useMemo(
    () => (publishableKey ? loadStripe(publishableKey) : null),
    [publishableKey]
  );

  const [mountedCheckout, setMountedCheckout] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionKey, setSessionKey] = useState(0);

  const fetchClientSecret = useCallback(async (): Promise<string> => {
    setSessionError(null);
    const response = await fetch('/api/payments/stripe/checkout-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicleId,
        startDate,
        endDate,
        protectionPlan,
      }),
    });

    const data = (await response.json()) as {
      ok?: boolean;
      clientSecret?: string;
      error?: string;
    };

    if (!response.ok || !data.ok || !data.clientSecret) {
      const msg = data.error ?? 'No se pudo iniciar la sesión de Stripe.';
      setSessionError(msg);
      throw new Error(msg);
    }

    return data.clientSecret;
  }, [vehicleId, startDate, endDate, protectionPlan]);

  if (!stripePromise) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2 text-xs text-amber-900">
        <div className="flex items-center gap-2 font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Stripe Embedded Checkout pendiente de claves</span>
        </div>
        <p className="leading-relaxed">
          La integración con Stripe está lista, pero aún no se ha configurado{' '}
          <code>NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code> en este entorno. Selecciona otro método
          de pago mientras se activan las credenciales.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0F1E36]">
          <CreditCard className="w-4 h-4 text-indigo-700" aria-hidden="true" />
          <span>Pago instantáneo con Stripe</span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
          <Lock className="w-3 h-3" aria-hidden="true" />
          <span>Confirmación automática</span>
        </span>
      </div>

      {!mountedCheckout ? (
        <div className="space-y-3">
          <p className="text-xs text-[#475569] leading-relaxed">
            Paga <strong>${totalDueUsd} USD</strong> con tarjeta de crédito o débito de forma
            segura sin salir de RUEDALO. Tu reserva se confirmará automáticamente al completarse el
            pago.
          </p>
          <button
            type="button"
            onClick={() => {
              if (!termsAccepted) {
                onRequireTerms();
                return;
              }
              setSessionError(null);
              setMountedCheckout(true);
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-sm font-semibold transition-colors"
          >
            Continuar al pago seguro con Stripe (${totalDueUsd} USD)
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sessionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-start justify-between gap-2"
            >
              <span>{sessionError}</span>
              <button
                type="button"
                onClick={() => {
                  setSessionError(null);
                  setSessionKey((k) => k + 1);
                }}
                className="inline-flex items-center gap-1 font-semibold underline shrink-0"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reintentar</span>
              </button>
            </div>
          )}
          <div className="rounded-xl overflow-hidden bg-white border border-[#E2E8F0] p-2">
            <EmbeddedCheckoutProvider
              key={sessionKey}
              stripe={stripePromise}
              options={{ fetchClientSecret }}
            >
              <EmbeddedCheckout />
            </EmbeddedCheckoutProvider>
          </div>
        </div>
      )}
    </div>
  );
}
