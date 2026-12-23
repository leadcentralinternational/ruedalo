import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStripeLineItems,
  isStripeMethodName,
  mapStripeSessionToUiStatus,
  usdToStripeCents,
} from './stripe-checkout';

test('isStripeMethodName detects Stripe method names', () => {
  assert.equal(isStripeMethodName('Stripe'), true);
  assert.equal(isStripeMethodName('stripe embedded'), true);
  assert.equal(isStripeMethodName('Zelle'), false);
  assert.equal(isStripeMethodName(null), false);
});

test('usdToStripeCents converts USD safely to integer cents', () => {
  assert.equal(usdToStripeCents(125.5), 12550);
  assert.equal(usdToStripeCents(19.99), 1999);
  assert.equal(usdToStripeCents(0), 0);
  assert.equal(usdToStripeCents(-10), 0);
});

test('buildStripeLineItems creates itemized USD cent line items totaling exact booking due', () => {
  const items = buildStripeLineItems({
    vehicleTitle: 'Toyota Corolla 2023',
    days: 3,
    baseSubtotal: 150,
    protectionLabel: 'Estándar',
    protectionTotal: 36,
    serviceFee: 15,
    refundableDeposit: 200,
  });

  assert.equal(items.length, 4);
  const sumCents = items.reduce((acc, item) => acc + item.unitAmountCents * item.quantity, 0);
  assert.equal(sumCents, 40100);
});

test('buildStripeLineItems omits zero-value optional items (e.g. basic protection)', () => {
  const items = buildStripeLineItems({
    vehicleTitle: 'Hyundai Tucson 2022',
    days: 2,
    baseSubtotal: 120,
    protectionLabel: 'Básica',
    protectionTotal: 0,
    serviceFee: 12,
    refundableDeposit: 150,
  });

  assert.equal(items.length, 3);
  assert.ok(items.every((i) => i.unitAmountCents > 0));
});

test('mapStripeSessionToUiStatus maps Stripe session states accurately', () => {
  assert.equal(mapStripeSessionToUiStatus('complete', 'paid'), 'paid');
  assert.equal(mapStripeSessionToUiStatus('complete', 'unpaid'), 'processing');
  assert.equal(mapStripeSessionToUiStatus('open', 'unpaid'), 'open');
  assert.equal(mapStripeSessionToUiStatus('expired', 'unpaid'), 'expired');
  assert.equal(mapStripeSessionToUiStatus(null, null), 'failed');
});
