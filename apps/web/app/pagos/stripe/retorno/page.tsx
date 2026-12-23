'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Clock, XCircle, Loader2, ArrowRight } from 'lucide-react';
import type { StripeSessionUiStatus } from '@/lib/stripe-checkout';

interface SessionStatusPayload {
  ok?: boolean;
  uiStatus?: StripeSessionUiStatus;
  bookingCode?: string | null;
  amountTotalUsd?: number | null;
  customerEmail?: string | null;
  error?: string;
}

function StripeReturnContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session_id');
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<SessionStatusPayload | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setResult({ ok: false, error: 'No se recibió el identificador de sesión de Stripe.' });
      setLoading(false);
      return;
    }

    let active = true;
    fetch(`/api/payments/stripe/session-status?session_id=${encodeURIComponent(sessionId)}`)
      .then((res) => res.json())
      .then((data: SessionStatusPayload) => {
        if (!active) return;
        setResult(data);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setResult({ ok: false, error: 'Error consultando el estado de tu pago en Stripe.' });
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center space-y-3">
        <Loader2 className="w-8 h-8 text-[#00B4D8] animate-spin" aria-hidden="true" />
        <p className="text-sm font-medium text-[#0F1E36]">
          Verificando tu pago con Stripe...
        </p>
      </div>
    );
  }

  const uiStatus = result?.uiStatus ?? 'failed';

  return (
    <main className="min-h-[70vh] flex items-center justify-center p-6 bg-[#F8FAFC]">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-[#E2E8F0] p-6 sm:p-8 shadow-sm space-y-5">
        {result?.ok && uiStatus === 'paid' ? (
          <>
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              {result.bookingCode && (
                <p className="text-xs font-mono font-semibold text-[#2B4C7E]">
                  Reserva {result.bookingCode}
                </p>
              )}
              <h1 className="font-display text-2xl font-bold text-[#0F1E36]">
                ¡Pago confirmado con Stripe!
              </h1>
              <p className="text-sm text-[#64748B] leading-relaxed">
                Recibimos tu pago
                {typeof result.amountTotalUsd === 'number'
                  ? ` por $${result.amountTotalUsd.toFixed(2)} USD`
                  : ''}
                . Tu reserva ya está confirmada y el chat con el anfitrión está disponible en{' '}
                <strong>Mis viajes</strong>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Link
                href="/mis-viajes"
                className="flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Ir a Mis viajes</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/"
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#CBD5E1] text-[#0F1E36] hover:bg-[#F8FAFC] text-sm font-medium inline-flex items-center justify-center transition-colors"
              >
                Explorar carros
              </Link>
            </div>
          </>
        ) : result?.ok && uiStatus === 'processing' ? (
          <>
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <Clock className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[#0F1E36]">
                Pago en verificación
              </h1>
              <p className="text-sm text-[#64748B] leading-relaxed">
                Stripe está terminando de procesar tu pago. Te notificaremos automáticamente en
                cuanto se confirme tu reserva.
              </p>
            </div>
            <Link
              href="/mis-viajes"
              className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-sm font-semibold inline-flex items-center justify-center transition-colors"
            >
              Ver estado en Mis viajes
            </Link>
          </>
        ) : (
          <>
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600">
              <XCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[#0F1E36]">
                No se completó el pago
              </h1>
              <p className="text-sm text-[#64748B] leading-relaxed">
                {result?.error ??
                  'La sesión de Stripe expiró o fue cancelada antes de finalizar el cobro. Puedes volver a intentarlo desde el catálogo.'}
              </p>
            </div>
            <Link
              href="/"
              className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center transition-colors"
            >
              Volver a explorar vehículos
            </Link>
          </>
        )}
      </div>
    </main>
  );
}

export default function StripeReturnPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center p-6 text-sm text-[#64748B]">
          Cargando estado del pago...
        </div>
      }
    >
      <StripeReturnContent />
    </Suspense>
  );
}
