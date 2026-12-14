import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminBookingRecord,
  computeCityMetrics,
  computeDashboardKpis,
  computePaymentMethodMetrics,
  DEFAULT_PLATFORM_SETTINGS,
  filterAdminBookings,
  filterAdminVehicles,
  serializeBookingsToCsv,
  transitionBookingStatus,
  validateAdminVehicleForm,
  validatePlatformSettings,
} from './admin-logic';
import {
  INITIAL_ADMIN_BOOKINGS,
  INITIAL_ADMIN_VEHICLES,
  INITIAL_KYC_QUEUE,
} from './admin-seed';

test('computeDashboardKpis aggregates GMV, escrow, pending KYC, and occupancy accurately', () => {
  const kpis = computeDashboardKpis({
    bookings: INITIAL_ADMIN_BOOKINGS,
    vehicles: INITIAL_ADMIN_VEHICLES,
    verifications: INITIAL_KYC_QUEUE,
  });

  // Excludes canceled booking RN-841219 ($255)
  assert.equal(kpis.totalGmvUsd, 558 + 510 + 671 + 420 + 471 + 427 + 240);
  assert.equal(kpis.activeBookingsCount, 3); // 2 En curso + 1 Confirmada
  assert.equal(kpis.incidentsCount, 1);
  assert.equal(kpis.pendingVerificationsCount, 3);
  assert.equal(kpis.escrowHeldUsd, 250 + 150 + 180);
  assert.equal(kpis.activeFleetCount, 5);
  assert.equal(kpis.totalFleetCount, 6);
  assert.equal(kpis.occupancyPercent, 60); // 3 active vehicles / 5 active fleet
});

test('transitionBookingStatus updates booking lifecycle and escrow state cleanly', () => {
  const active = INITIAL_ADMIN_BOOKINGS[0];
  const completed = transitionBookingStatus(active, 'complete_release');
  assert.equal(completed.status, 'Completada');
  assert.equal(completed.depositStatus, 'Reembolsado');

  const flagged = transitionBookingStatus(
    active,
    'flag_incident',
    'Rayón lateral izquierdo'
  );
  assert.equal(flagged.status, 'Incidencia');
  assert.equal(flagged.depositStatus, 'Retenido');
  assert.equal(flagged.payoutStatus, 'Retenido');
  assert.equal(flagged.incidentNote, 'Rayón lateral izquierdo');

  const canceled = transitionBookingStatus(active, 'cancel');
  assert.equal(canceled.status, 'Cancelada');
  assert.equal(canceled.depositStatus, 'Reembolsado');
});

test('buildAdminBookingRecord computes 80/20 host payout and platform revenue', () => {
  const vehicle = INITIAL_ADMIN_VEHICLES[0]; // $118/day, $250 deposit
  const created = buildAdminBookingRecord({
    vehicle,
    driverName: 'Sofía Castillo',
    driverEmail: 'sofia@ejemplo.com',
    driverPhone: '+58 412 555 9999',
    driverLicense: 'V-20111222',
    startDate: '2026-12-20',
    endDate: '2026-12-23',
    days: 3,
    protectionPlan: 'estandar',
    paymentMethod: 'Zelle',
    hostSharePercent: 80,
    code: 'RN-999001',
  });

  // Base = 354, protection = 36, serviceFee (8%) = 28 -> tripTotal = 418
  // Host payout = round(354 * 0.8) = 283 -> platformRevenue = 418 - 283 = 135
  assert.equal(created.baseSubtotal, 354);
  assert.equal(created.tripTotal, 418);
  assert.equal(created.hostPayoutAmount, 283);
  assert.equal(created.platformRevenue, 135);
  assert.equal(created.totalDueNow, 668);
  assert.equal(created.depositStatus, 'En custodia');
});

test('filterAdminBookings and filterAdminVehicles filter by query, status, and category', () => {
  const byStatus = filterAdminBookings(INITIAL_ADMIN_BOOKINGS, {
    query: '',
    status: 'Incidencia',
    city: 'Todas',
  });
  assert.equal(byStatus.length, 1);
  assert.equal(byStatus[0].code, 'RN-841522');

  const byQuery = filterAdminBookings(INITIAL_ADMIN_BOOKINGS, {
    query: 'RN-841920',
    status: 'Todas',
    city: 'Todas',
  });
  assert.equal(byQuery.length, 1);

  const electricFleet = filterAdminVehicles(INITIAL_ADMIN_VEHICLES, {
    query: '',
    category: 'Eléctricos',
    status: 'Activo',
  });
  assert.equal(electricFleet.length, 2);
});

test('computeCityMetrics and computePaymentMethodMetrics sum shares consistently', () => {
  const cities = computeCityMetrics(
    INITIAL_ADMIN_BOOKINGS,
    INITIAL_ADMIN_VEHICLES
  );
  assert.equal(cities[0].city, 'Caracas');
  assert.ok(cities.every((c) => c.sharePercent >= 0 && c.sharePercent <= 100));

  const payments = computePaymentMethodMetrics(INITIAL_ADMIN_BOOKINGS);
  assert.equal(payments.length, 4);
  assert.equal(payments[0].method, 'Zelle');
});

test('validateAdminVehicleForm and validatePlatformSettings reject invalid values', () => {
  const vehErrors = validateAdminVehicleForm({
    brand: '',
    model: 'A',
    year: '2005',
    plateNumber: '12',
    city: '',
    category: 'SUV',
    dailyRate: '10',
    depositAmount: '10',
    hostName: 'Al',
    insuranceProvider: '',
    airportDelivery: false,
  });
  assert.ok(vehErrors.brand);
  assert.ok(vehErrors.year);
  assert.ok(vehErrors.plateNumber);
  assert.ok(vehErrors.dailyRate);
  assert.ok(vehErrors.depositAmount);

  const settingsErrors = validatePlatformSettings({
    ...DEFAULT_PLATFORM_SETTINGS,
    hostSharePercent: 40,
    enabledCities: [],
  });
  assert.ok(settingsErrors.hostSharePercent);
  assert.ok(settingsErrors.enabledCities);

  const validSettings = validatePlatformSettings(DEFAULT_PLATFORM_SETTINGS);
  assert.equal(Object.keys(validSettings).length, 0);
});

test('serializeBookingsToCsv outputs header and rows matching count', () => {
  const csv = serializeBookingsToCsv(INITIAL_ADMIN_BOOKINGS.slice(0, 2));
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('Codigo,Vehiculo,Ciudad'));
  assert.ok(lines[1].includes('RN-841920'));
});
