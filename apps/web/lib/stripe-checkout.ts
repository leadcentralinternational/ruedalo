export interface StripeLineItemSpec {
  name: string;
  description?: string;
  unitAmountCents: number;
  quantity: number;
}

export interface StripeBookingPricingInput {
  vehicleTitle: string;
  days: number;
  baseSubtotal: number;
  protectionLabel: string;
  protectionTotal: number;
  serviceFee: number;
  refundableDeposit: number;
}

export type StripeSessionUiStatus = 'paid' | 'open' | 'expired' | 'processing' | 'failed';

export function isStripeMethodName(methodName: string | null | undefined): boolean {
  if (!methodName) return false;
  return methodName.trim().toLowerCase().includes('stripe');
}

export function isStripeServerConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function isStripeClientConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim());
}

export function usdToStripeCents(amountUsd: number): number {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) return 0;
  return Math.round(amountUsd * 100);
}

/**
 * Construye los line_items desglosados en centavos USD para Stripe Checkout Session
 * usando exclusivamente montos calculados en el servidor.
 */
export function buildStripeLineItems(input: StripeBookingPricingInput): StripeLineItemSpec[] {
  const items: StripeLineItemSpec[] = [];
  const rentalCents = usdToStripeCents(input.baseSubtotal);
  if (rentalCents > 0) {
    items.push({
      name: `Alquiler ${input.vehicleTitle}`,
      description: `${input.days} ${input.days === 1 ? 'día' : 'días'} de alquiler`,
      unitAmountCents: rentalCents,
      quantity: 1,
    });
  }

  const protectionCents = usdToStripeCents(input.protectionTotal);
  if (protectionCents > 0) {
    items.push({
      name: `Plan de protección ${input.protectionLabel}`,
      description: 'Cobertura de viaje RUEDALO',
      unitAmountCents: protectionCents,
      quantity: 1,
    });
  }

  const feeCents = usdToStripeCents(input.serviceFee);
  if (feeCents > 0) {
    items.push({
      name: 'Gestión y verificación RUEDALO',
      description: 'Tarifa de servicio y custodia',
      unitAmountCents: feeCents,
      quantity: 1,
    });
  }

  const depositCents = usdToStripeCents(input.refundableDeposit);
  if (depositCents > 0) {
    items.push({
      name: 'Depósito de garantía reembolsable',
      description: 'Se libera tras la devolución conforme (48 h)',
      unitAmountCents: depositCents,
      quantity: 1,
    });
  }

  return items;
}

export function mapStripeSessionToUiStatus(
  sessionStatus: string | null | undefined,
  paymentStatus: string | null | undefined
): StripeSessionUiStatus {
  if (sessionStatus === 'complete' && paymentStatus === 'paid') {
    return 'paid';
  }
  if (sessionStatus === 'complete' && paymentStatus === 'unpaid') {
    return 'processing';
  }
  if (sessionStatus === 'open') {
    return 'open';
  }
  if (sessionStatus === 'expired') {
    return 'expired';
  }
  return 'failed';
}
