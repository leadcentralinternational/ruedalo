import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractBinanceAccountSummary,
  isBinanceMethodName,
  parseBinanceConfig,
  resolveBinanceQrDisplay,
} from './binance-pay';

test('isBinanceMethodName detects Binance variants case-insensitively', () => {
  assert.equal(isBinanceMethodName('Binance Pay'), true);
  assert.equal(isBinanceMethodName('binance usdt'), true);
  assert.equal(isBinanceMethodName('Zelle'), false);
  assert.equal(isBinanceMethodName(null), false);
});

test('extractBinanceAccountSummary extracts Pay ID/email and account holder', () => {
  const summary = extractBinanceAccountSummary([
    { label: 'Correo / Pay ID', value: 'pagos@ruedalo.com' },
    { label: 'Titular', value: 'RUEDALO C.A.' },
  ]);
  assert.equal(summary.payIdOrEmail, 'pagos@ruedalo.com');
  assert.equal(summary.accountHolder, 'RUEDALO C.A.');
});

test('resolveBinanceQrDisplay prioritizes dynamic order over static QR', () => {
  const resolved = resolveBinanceQrDisplay({
    amountUsd: 145.5,
    fields: [{ label: 'Correo / Pay ID', value: '123456789' }],
    config: { qr_image_url: '/api/storage/r2-image/payment-methods/qr.png' },
    dynamicOrder: {
      qrContent: 'https://app.binance.com/qr/dplk12345',
      checkoutUrl: 'https://pay.binance.com/checkout/abc',
    },
  });
  assert.equal(resolved.mode, 'dynamic_qr');
  assert.equal(resolved.amountPrefilled, true);
  assert.equal(resolved.qrTextToEncode, 'https://app.binance.com/qr/dplk12345');
  assert.equal(resolved.checkoutUrl, 'https://pay.binance.com/checkout/abc');
});

test('resolveBinanceQrDisplay falls back to static QR image when no dynamic order exists', () => {
  const resolved = resolveBinanceQrDisplay({
    amountUsd: 210,
    fields: [
      { label: 'Correo / Pay ID', value: '987654321' },
      { label: 'Titular', value: 'Ruedalo Ops' },
    ],
    config: {
      qr_image_url: '/api/storage/r2-image/payment-methods/binance-qr.png',
      currency: 'usdt',
    },
  });
  assert.equal(resolved.mode, 'static_qr_image');
  assert.equal(resolved.amountPrefilled, false);
  assert.equal(resolved.qrImageUrl, '/api/storage/r2-image/payment-methods/binance-qr.png');
  assert.equal(resolved.currency, 'USDT');
  assert.match(resolved.badgeText, /210\.00 USDT/);
});

test('resolveBinanceQrDisplay falls back to static QR payload string when image is absent', () => {
  const resolved = resolveBinanceQrDisplay({
    amountUsd: 80,
    fields: [{ label: 'Pay ID', value: '44556677' }],
    config: { qr_payload: 'https://app.binance.com/qr/dplkSTATIC99' },
  });
  assert.equal(resolved.mode, 'static_qr_payload');
  assert.equal(resolved.qrTextToEncode, 'https://app.binance.com/qr/dplkSTATIC99');
  assert.equal(resolved.checkoutUrl, 'https://app.binance.com/qr/dplkSTATIC99');
});

test('resolveBinanceQrDisplay falls back to manual_copy_only when neither QR image nor payload is set', () => {
  const resolved = resolveBinanceQrDisplay({
    amountUsd: 55,
    fields: [{ label: 'Correo / Pay ID', value: 'pagos@ruedalo.com' }],
    config: parseBinanceConfig(null),
  });
  assert.equal(resolved.mode, 'manual_copy_only');
  assert.equal(resolved.qrImageUrl, null);
  assert.equal(resolved.qrTextToEncode, null);
});
