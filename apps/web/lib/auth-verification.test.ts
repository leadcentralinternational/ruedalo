import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIdentityProgress,
  createInitialIdentityState,
  getInitials,
  validateDriverLicense,
  validateIdentityDocument,
  validateLoginForm,
  validateMedicalSelfie,
  validateRegisterForm,
  validateVehicleVerificationForm,
} from './auth-verification';

test('validateLoginForm rejects invalid email and short password', () => {
  const bad = validateLoginForm({ email: 'correo-invalido', password: '123' });
  assert.ok(bad.email);
  assert.ok(bad.password);

  const ok = validateLoginForm({
    email: 'maria@ruedalo.app',
    password: 'Password123',
  });
  assert.equal(Object.keys(ok).length, 0);
});

test('validateRegisterForm enforces matching passwords and phone digits', () => {
  const bad = validateRegisterForm({
    fullName: 'Ma',
    email: 'bad',
    phone: '12',
    password: 'secret',
    confirmPassword: 'other',
  });
  assert.ok(bad.fullName);
  assert.ok(bad.email);
  assert.ok(bad.phone);
  assert.ok(bad.confirmPassword);

  const ok = validateRegisterForm({
    fullName: 'María González',
    email: 'maria@ruedalo.app',
    phone: '+58 412 555 1234',
    password: 'Password123',
    confirmPassword: 'Password123',
  });
  assert.equal(Object.keys(ok).length, 0);
});

test('identity verification validators require numbers, expiry, and files', () => {
  const docBad = validateIdentityDocument({
    docNumber: '12',
    expiryDate: '',
    fileName: '',
  });
  assert.ok(docBad.docNumber);
  assert.ok(docBad.expiryDate);
  assert.ok(docBad.fileName);

  const docPast = validateIdentityDocument({
    docNumber: '18894231',
    expiryDate: '1988-10-29',
    fileName: 'cedula.pdf',
  });
  assert.ok(docPast.expiryDate);

  const licOk = validateDriverLicense({
    licenseNumber: 'V-19482711',
    expiryDate: '2029-05-01',
    fileName: 'licencia.jpg',
  });
  assert.equal(Object.keys(licOk).length, 0);

  const medOk = validateMedicalSelfie({
    medicalCertNumber: 'CM-88291',
    medicalExpiryDate: '2028-04-01',
    selfieFileName: 'selfie.jpg',
  });
  assert.equal(Object.keys(medOk).length, 0);
});

test('validateVehicleVerificationForm handles own policy vs RUEDALO managed policy', () => {
  const missingOwnPolicy = validateVehicleVerificationForm({
    vehicleTitle: 'Toyota Corolla Cross 2024',
    plateNumber: 'AB123CD',
    vinLastSix: '987654',
    ownershipDocName: 'titulo.pdf',
    circulationCardName: 'carnet.pdf',
    insuranceOption: 'propia',
    insurerName: '',
    policyNumber: '',
    mileageKm: '24500',
    photosFront: 'frente.jpg',
    photosRear: 'trasera.jpg',
    photosInterior: 'interior.jpg',
    photosOdometer: 'odometro.jpg',
  });
  assert.ok(missingOwnPolicy.insurerName);
  assert.ok(missingOwnPolicy.policyNumber);

  const validWithRuedaloInsurance = validateVehicleVerificationForm({
    vehicleTitle: 'Toyota Corolla Cross 2024',
    plateNumber: 'AB123CD',
    vinLastSix: '987654',
    ownershipDocName: 'titulo.pdf',
    circulationCardName: 'carnet.pdf',
    insuranceOption: 'ruedalo',
    insurerName: '',
    policyNumber: '',
    mileageKm: '24500',
    photosFront: 'frente.jpg',
    photosRear: 'trasera.jpg',
    photosInterior: 'interior.jpg',
    photosOdometer: 'odometro.jpg',
  });
  assert.equal(Object.keys(validWithRuedaloInsurance).length, 0);
});

test('computeIdentityProgress tracks completion percentage and overall status', () => {
  const initial = createInitialIdentityState('+58 412 555 1234');
  assert.equal(computeIdentityProgress(initial).percent, 0);
  assert.equal(computeIdentityProgress(initial).overallStatus, 'pendiente');

  const partial = {
    ...initial,
    phone: { ...initial.phone, status: 'verificado' as const },
    document: { ...initial.document, status: 'en_revision' as const },
  };
  const summary = computeIdentityProgress(partial);
  assert.equal(summary.completed, 2);
  assert.equal(summary.verifiedCount, 1);
  assert.equal(summary.percent, 50);
  assert.equal(summary.overallStatus, 'en_revision');
  assert.equal(getInitials('Carlos Andrés Rojas'), 'CR');
});
