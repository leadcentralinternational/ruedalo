import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHostEarnings,
  calculateTripDays,
  calculateTripPricing,
  filterAndSortVehicles,
  formatHybridFuel,
  isVehicleAvailableWithBuffer,
  normalizeFuelType,
  resolveVehiclePhotoUrl,
  validateBookingForm,
  validateHostListingForm,
} from './rental-logic';
import { INITIAL_VEHICLES } from './catalog';

test('calculateTripDays computes positive day counts and rejects reversed dates', () => {
  assert.equal(calculateTripDays('2026-12-12', '2026-12-15'), 3);
  assert.equal(calculateTripDays('2026-12-15', '2026-12-15'), 0);
  assert.equal(calculateTripDays('2026-12-16', '2026-12-12'), 0);
});

test('calculateTripPricing returns exact itemized breakdown with protection and deposit', () => {
  const result = calculateTripPricing({
    dailyRate: 100,
    days: 3,
    protectionPlan: 'estandar',
    depositAmount: 200,
  });

  assert.equal(result.days, 3);
  assert.equal(result.baseSubtotal, 300);
  assert.equal(result.protectionTotal, 36);
  assert.equal(result.serviceFee, 24);
  assert.equal(result.tripTotal, 360);
  assert.equal(result.refundableDeposit, 200);
  assert.equal(result.totalDueNow, 560);
});

test('calculateHostEarnings applies 80/20 Alruedo-style host revenue split', () => {
  const earnings = calculateHostEarnings({
    dailyRate: 80,
    daysPerMonth: 15,
  });

  assert.equal(earnings.grossMonthly, 1200);
  assert.equal(earnings.netMonthly, 960);
  assert.equal(earnings.platformFeeMonthly, 240);
  assert.equal(earnings.netAnnual, 11520);
});

test('filterAndSortVehicles filters by city, category, favorites, and sorts by price', () => {
  const caracasOnly = filterAndSortVehicles(INITIAL_VEHICLES, {
    query: 'Caracas',
    category: 'Todos',
    sortBy: 'precio_asc',
    favoritesOnly: false,
    favoriteIds: [],
  });
  assert.equal(caracasOnly.length, 2);
  assert.equal(caracasOnly[0].dailyRate <= caracasOnly[1].dailyRate, true);

  const electricOnly = filterAndSortVehicles(INITIAL_VEHICLES, {
    query: '',
    category: 'Eléctricos',
    sortBy: 'rating',
    favoritesOnly: false,
    favoriteIds: [],
  });
  assert.equal(electricOnly.length, 2);
  assert.equal(electricOnly.every((v) => v.category === 'Eléctricos'), true);

  const favoritesOnly = filterAndSortVehicles(INITIAL_VEHICLES, {
    query: '',
    category: 'Todos',
    sortBy: 'recomendados',
    favoritesOnly: true,
    favoriteIds: ['veh-c40-2024'],
  });
  assert.equal(favoritesOnly.length, 1);
  assert.equal(favoritesOnly[0].id, 'veh-c40-2024');
});

test('validateBookingForm catches missing or invalid driver fields and dates', () => {
  const badErrors = validateBookingForm({
    driverName: 'A',
    driverEmail: 'not-an-email',
    driverPhone: '123',
    driverLicense: '',
    startDate: '2026-12-20',
    endDate: '2026-12-18',
  });

  assert.ok(badErrors.driverName);
  assert.ok(badErrors.driverEmail);
  assert.ok(badErrors.driverPhone);
  assert.ok(badErrors.driverLicense);
  assert.ok(badErrors.dates);

  const goodErrors = validateBookingForm({
    driverName: 'Luis Pérez',
    driverEmail: 'luis@example.com',
    driverPhone: '+58 412 555 1234',
    driverLicense: 'V-19482711',
    startDate: '2026-12-12',
    endDate: '2026-12-15',
  });
  assert.equal(Object.keys(goodErrors).length, 0);
});

test('validateHostListingForm enforces complete host vehicle submission fields', () => {
  const errors = validateHostListingForm({
    brand: '',
    model: '',
    year: '2005',
    city: '',
    category: 'SUV',
    transmission: 'Automático',
    fuel: 'Gasolina',
    dailyRate: '5',
    seats: '5',
    airportDelivery: false,
    hostName: '',
    hostPhone: '12',
    description: 'corto',
  });

  assert.ok(errors.brand);
  assert.ok(errors.model);
  assert.ok(errors.year);
  assert.ok(errors.city);
  assert.ok(errors.dailyRate);
  assert.ok(errors.hostName);
  assert.ok(errors.hostPhone);
  assert.ok(errors.description);
});

test('isVehicleAvailableWithBuffer blocks +2 safety days after booking end', () => {
  const bookedRanges = [{ start: '2026-12-01', end: '2026-12-01' }];
  assert.equal(
    isVehicleAvailableWithBuffer(bookedRanges, '2026-12-01', '2026-12-02', 2),
    false
  );
  assert.equal(
    isVehicleAvailableWithBuffer(bookedRanges, '2026-12-02', '2026-12-03', 2),
    false
  );
  assert.equal(
    isVehicleAvailableWithBuffer(bookedRanges, '2026-12-03', '2026-12-05', 2),
    true
  );
});

test('fuel helpers support Gasoil, Gas, and dual-fuel Hybrid combinations', () => {
  assert.equal(normalizeFuelType('Gasoil'), 'Gasoil');
  assert.equal(normalizeFuelType('diesel'), 'Gasoil');
  assert.equal(normalizeFuelType('Gas'), 'Gas');
  assert.equal(normalizeFuelType('Eléctrico'), 'Eléctrico');
  const dual = formatHybridFuel('Gasolina', 'Gas');
  assert.equal(dual, 'Híbrido (Gasolina / Gas)');
  assert.equal(normalizeFuelType(dual), 'Híbrido (Gasolina / Gas)');
  assert.equal(
    normalizeFuelType('Híbrido (Gasolina / Eléctrico)'),
    'Híbrido (Gasolina / Eléctrico)'
  );
});

test('resolveVehiclePhotoUrl resolves R2 keys to /api/storage/r2-image and ignores placeholder domains', () => {
  assert.equal(
    resolveVehiclePhotoUrl('vehicles/u1/v1/foto.jpg', 'vehicles/u1/v1/foto.jpg'),
    '/api/storage/r2-image/vehicles/u1/v1/foto.jpg'
  );
  assert.equal(
    resolveVehiclePhotoUrl(
      'https://cdn.ruedalo.example.com/vehicles/u1/v1/foto.jpg',
      'vehicles/u1/v1/foto.jpg'
    ),
    '/api/storage/r2-image/vehicles/u1/v1/foto.jpg'
  );
  assert.equal(
    resolveVehiclePhotoUrl('https://media.ruedalo.com/vehicles/u1/foto.jpg', 'vehicles/u1/foto.jpg'),
    'https://media.ruedalo.com/vehicles/u1/foto.jpg'
  );
  assert.equal(resolveVehiclePhotoUrl(null, null), null);
});
