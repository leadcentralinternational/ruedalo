import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_SUPABASE_BUCKETS,
  buildExecutionPlan,
  extractSupabaseProjectRef,
  parseCliArgs,
  parseSelectionInput,
} from './segments';

test('parseSelectionInput soporta selección numérica separada por comas (ej: 2,5,6)', () => {
  const parsed = parseSelectionInput('2, 5, 6');
  assert.equal(parsed.isAll, false);
  assert.deepEqual(parsed.segments, ['clients', 'payments', 'payouts']);
});

test('parseSelectionInput soporta 0 como reinicio integral (all) y combinaciones como 0,9', () => {
  const allOnly = parseSelectionInput('0');
  assert.equal(allOnly.isAll, true);
  assert.deepEqual(allOnly.segments, []);

  const allPlusConfig = parseSelectionInput('0,9');
  assert.equal(allPlusConfig.isAll, true);
  assert.deepEqual(allPlusConfig.segments, ['config']);
});

test('parseSelectionInput soporta alias en español e inglés y rechaza inválidos', () => {
  const parsed = parseSelectionInput('validaciones, pagos, liquidaciones');
  assert.deepEqual(parsed.segments, ['kyc', 'payments', 'payouts']);

  assert.throws(() => parseSelectionInput(''), /al menos una opción/i);
  assert.throws(() => parseSelectionInput('99'), /inválida/i);
  assert.throws(() => parseSelectionInput('inexistente'), /desconocido/i);
});

test('buildExecutionPlan para 0 (All) vacía toda la BD operativa, R2 y Storage preservando admins y config', () => {
  const plan = buildExecutionPlan(parseSelectionInput('0'));
  assert.equal(plan.isAll, true);
  assert.equal(plan.purgeR2, true);
  assert.deepEqual(plan.supabaseBuckets, [...ALL_SUPABASE_BUCKETS]);
  assert.equal(plan.deleteNonAdminAuthUsers, true);
  assert.equal(plan.deleteAdmins, false);
  assert.equal(plan.resetClientKyc, false);
  assert.equal(plan.ledgerScope, 'all');

  assert.ok(plan.tablesToDelete.includes('clients'));
  assert.ok(plan.tablesToDelete.includes('vehicles'));
  assert.ok(plan.tablesToDelete.includes('bookings'));
  assert.ok(plan.tablesToDelete.includes('payments'));
  assert.ok(plan.tablesToDelete.includes('payouts'));
  assert.ok(!plan.tablesToDelete.includes('users'));
  assert.ok(!plan.tablesToDelete.includes('payment_methods'));
  assert.ok(!plan.tablesToDelete.includes('system_settings'));

  // Orden FK: hijos antes que padres
  assert.ok(plan.tablesToDelete.indexOf('payments') < plan.tablesToDelete.indexOf('bookings'));
  assert.ok(plan.tablesToDelete.indexOf('bookings') < plan.tablesToDelete.indexOf('vehicles'));
  assert.ok(plan.tablesToDelete.indexOf('vehicles') < plan.tablesToDelete.indexOf('clients'));
});

test('buildExecutionPlan para 1 (KYC) no borra clients y activa resetClientKyc', () => {
  const plan = buildExecutionPlan(parseSelectionInput('1'));
  assert.deepEqual(plan.tablesToDelete, ['kyc_documents']);
  assert.equal(plan.resetClientKyc, true);
  assert.equal(plan.deleteNonAdminAuthUsers, false);
  assert.deepEqual(plan.supabaseBuckets, ['kyc-documents']);
  assert.equal(plan.purgeR2, false);
  assert.equal(plan.ledgerScope, 'none');
});

test('buildExecutionPlan para 3 (Vehículos) agrega cascada automática de bookings/payments/payouts/disputes y R2', () => {
  const plan = buildExecutionPlan(parseSelectionInput('3'));
  assert.ok(plan.autoIncludedSegments.includes('bookings'));
  assert.ok(plan.autoIncludedSegments.includes('payments'));
  assert.ok(plan.autoIncludedSegments.includes('payouts'));
  assert.ok(plan.autoIncludedSegments.includes('disputes'));
  assert.equal(plan.purgeR2, true);
  assert.ok(plan.supabaseBuckets.includes('kyv-documents'));
  assert.ok(plan.supabaseBuckets.includes('payment-receipts'));
  assert.ok(plan.tablesToDelete.indexOf('bookings') < plan.tablesToDelete.indexOf('vehicles'));
});

test('buildExecutionPlan para 5 (Pagos) o 6 (Liquidaciones) aísla el alcance del ledger', () => {
  const payPlan = buildExecutionPlan(parseSelectionInput('5'));
  assert.equal(payPlan.ledgerScope, 'payments');
  assert.deepEqual(payPlan.tablesToDelete, ['ledger_entries', 'payments']);
  assert.deepEqual(payPlan.supabaseBuckets, ['payment-receipts']);
  assert.equal(payPlan.purgeR2, false);

  const payoutPlan = buildExecutionPlan(parseSelectionInput('6'));
  assert.equal(payoutPlan.ledgerScope, 'payouts');
  assert.deepEqual(payoutPlan.tablesToDelete, ['ledger_entries', 'payouts']);
  assert.deepEqual(payoutPlan.supabaseBuckets, []);

  const bothPlan = buildExecutionPlan(parseSelectionInput('5,6'));
  assert.equal(bothPlan.ledgerScope, 'all');
  assert.deepEqual(bothPlan.tablesToDelete, ['ledger_entries', 'payouts', 'payments']);
});

test('buildExecutionPlan respeta --skip-storage, --include-config y --include-admins', () => {
  const plan = buildExecutionPlan(parseSelectionInput('0'), {
    skipStorage: true,
    includeConfig: true,
    includeAdmins: true,
  });
  assert.equal(plan.purgeR2, false);
  assert.deepEqual(plan.supabaseBuckets, []);
  assert.ok(plan.tablesToDelete.includes('payment_methods'));
  assert.ok(plan.tablesToDelete.includes('system_settings'));
  assert.ok(plan.tablesToDelete.includes('users'));
  assert.equal(plan.deleteAdmins, true);
});

test('parseCliArgs valida flags y extractSupabaseProjectRef obtiene el project_ref', () => {
  const args = parseCliArgs(['--env', 'production', '--select', '2,5,6', '--dry-run', '--user', 'test@ruedalo.com']);
  assert.equal(args.env, 'production');
  assert.equal(args.selectionRaw, '2,5,6');
  assert.equal(args.dryRun, true);
  assert.equal(args.userFilter, 'test@ruedalo.com');

  assert.throws(() => parseCliArgs(['--env', 'staging']), /inválido/i);
  assert.equal(extractSupabaseProjectRef('https://doejrlieokifldyecuvl.supabase.co'), 'doejrlieokifldyecuvl');
});
