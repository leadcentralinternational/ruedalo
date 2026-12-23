export interface PaymentMethodField {
  label: string;
  value: string;
}

export interface BinancePaymentConfig {
  qr_image_url?: string | null;
  qr_payload?: string | null;
  currency?: string | null;
  prefer_dynamic_api?: boolean;
}

export interface DynamicBinanceOrderInfo {
  qrContent: string;
  checkoutUrl?: string | null;
  prepayId?: string | null;
  expiresAt?: string | null;
}

export type BinanceQrDisplayMode =
  | 'dynamic_qr'
  | 'static_qr_image'
  | 'static_qr_payload'
  | 'manual_copy_only';

export interface ResolvedBinanceQrDisplay {
  mode: BinanceQrDisplayMode;
  amountPrefilled: boolean;
  qrImageUrl: string | null;
  qrTextToEncode: string | null;
  checkoutUrl: string | null;
  currency: string;
  payIdOrEmail: string | null;
  accountHolder: string | null;
  badgeText: string;
  instructionText: string;
}

export function isBinanceMethodName(methodName: string | null | undefined): boolean {
  if (!methodName) return false;
  return methodName.trim().toLowerCase().includes('binance');
}

export function parseBinanceConfig(raw: unknown): BinancePaymentConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const qrImageUrl =
    typeof obj.qr_image_url === 'string' && obj.qr_image_url.trim().length > 0
      ? obj.qr_image_url.trim()
      : null;
  const qrPayload =
    typeof obj.qr_payload === 'string' && obj.qr_payload.trim().length > 0
      ? obj.qr_payload.trim()
      : null;
  const currency =
    typeof obj.currency === 'string' && obj.currency.trim().length > 0
      ? obj.currency.trim().toUpperCase()
      : 'USDT';
  const preferDynamicApi =
    typeof obj.prefer_dynamic_api === 'boolean' ? obj.prefer_dynamic_api : true;

  return {
    qr_image_url: qrImageUrl,
    qr_payload: qrPayload,
    currency,
    prefer_dynamic_api: preferDynamicApi,
  };
}

export function extractBinanceAccountSummary(fields: readonly PaymentMethodField[]): {
  payIdOrEmail: string | null;
  accountHolder: string | null;
} {
  let payIdOrEmail: string | null = null;
  let accountHolder: string | null = null;

  for (const field of fields) {
    const label = field.label.trim().toLowerCase();
    const value = field.value.trim();
    if (!value) continue;

    if (
      !payIdOrEmail &&
      (label.includes('pay id') ||
        label.includes('binance') ||
        label.includes('correo') ||
        label.includes('email') ||
        label.includes('id') ||
        value.includes('@'))
    ) {
      payIdOrEmail = value;
      continue;
    }

    if (
      !accountHolder &&
      (label.includes('titular') || label.includes('nombre') || label.includes('cuenta'))
    ) {
      accountHolder = value;
    }
  }

  return { payIdOrEmail, accountHolder };
}

/**
 * Resuelve qué modalidad de QR Binance debe mostrar el checkout:
 * 1. QR dinámico (monto + cuenta prellenado) si existe orden activa de Binance Pay API.
 * 2. Fallback QR estático en imagen subida por Admin.
 * 3. Fallback QR estático generado desde payload/texto configurado por Admin (o Pay ID si es enlace).
 * 4. Solo copia manual si aún no se cargó imagen ni payload QR.
 */
export function resolveBinanceQrDisplay(params: {
  amountUsd: number;
  fields: readonly PaymentMethodField[];
  config?: unknown;
  dynamicOrder?: DynamicBinanceOrderInfo | null;
}): ResolvedBinanceQrDisplay {
  const cfg = parseBinanceConfig(params.config);
  const currency = cfg.currency || 'USDT';
  const formattedAmount = Number.isFinite(params.amountUsd)
    ? params.amountUsd.toFixed(2)
    : '0.00';
  const { payIdOrEmail, accountHolder } = extractBinanceAccountSummary(params.fields);

  if (params.dynamicOrder?.qrContent?.trim()) {
    return {
      mode: 'dynamic_qr',
      amountPrefilled: true,
      qrImageUrl: null,
      qrTextToEncode: params.dynamicOrder.qrContent.trim(),
      checkoutUrl: params.dynamicOrder.checkoutUrl?.trim() || null,
      currency,
      payIdOrEmail,
      accountHolder,
      badgeText: `QR dinámico · ${formattedAmount} ${currency} prellenado`,
      instructionText:
        'Escanea este código desde la app de Binance. El monto exacto y la cuenta receptora ya vienen prellenados.',
    };
  }

  if (cfg.qr_image_url) {
    return {
      mode: 'static_qr_image',
      amountPrefilled: false,
      qrImageUrl: cfg.qr_image_url,
      qrTextToEncode: null,
      checkoutUrl: null,
      currency,
      payIdOrEmail,
      accountHolder,
      badgeText: `QR de cuenta Binance · Ingresa ${formattedAmount} ${currency}`,
      instructionText: `Escanea el QR de la cuenta RUEDALO desde Binance Pay, ingresa exactamente ${formattedAmount} ${currency} y luego carga tu referencia y comprobante.`,
    };
  }

  if (cfg.qr_payload) {
    return {
      mode: 'static_qr_payload',
      amountPrefilled: false,
      qrImageUrl: null,
      qrTextToEncode: cfg.qr_payload,
      checkoutUrl: /^https?:\/\//i.test(cfg.qr_payload) ? cfg.qr_payload : null,
      currency,
      payIdOrEmail,
      accountHolder,
      badgeText: `QR de cuenta Binance · Ingresa ${formattedAmount} ${currency}`,
      instructionText: `Escanea el QR de la cuenta RUEDALO desde Binance Pay, ingresa exactamente ${formattedAmount} ${currency} y luego carga tu referencia y comprobante.`,
    };
  }

  return {
    mode: 'manual_copy_only',
    amountPrefilled: false,
    qrImageUrl: null,
    qrTextToEncode: null,
    checkoutUrl: null,
    currency,
    payIdOrEmail,
    accountHolder,
    badgeText: `Pago manual · ${formattedAmount} ${currency}`,
    instructionText:
      'Copia el Binance Pay ID o correo receptor y el monto exacto, realiza el envío en Binance Pay y adjunta tu comprobante.',
  };
}
