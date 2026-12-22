import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canBookVehicle,
  canPublishVehicle,
  computeIdentityProgress,
  computeLevel1Progress,
  computeLevel2Progress,
  createInitialIdentityState,
  getInitials,
  isAllowedImageFile,
  validateDriverLicense,
  validateIdentityDocument,
  validateIdentitySelfie,
  validateLoginForm,
  validateMedicalCert,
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

test('Level 1 validators require valid CI and live-camera selfie with timestamp metadata', () => {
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

  const selfieWithoutLiveMeta = validateIdentitySelfie({
    selfieFileName: 'galeria.jpg',
    metadata: null,
  });
  assert.ok(selfieWithoutLiveMeta.selfieFileName);

  const selfieLiveOk = validateIdentitySelfie({
    selfieFileName: 'selfie-en-vivo-123.jpg',
    metadata: {
      capture_source: 'live_camera',
      captured_at_iso: '2026-12-22T21:45:00.000Z',
      captured_at_local: '22/12/2026 17:45:00',
      timezone: 'America/Caracas',
      camera_label: 'Cámara frontal',
      resolution: '1280x720',
      user_agent: 'test-agent',
    },
  });
  assert.equal(Object.keys(selfieLiveOk).length, 0);
});

test('Level 2 validators require both license sides as images (rejecting PDF) and valid medical cert', () => {
  assert.equal(isAllowedImageFile('licencia.pdf', 'application/pdf'), false);
  assert.equal(isAllowedImageFile('licencia.jpg', 'image/jpeg'), true);
  assert.equal(isAllowedImageFile('licencia.webp', 'image/webp'), true);

  const licMissingBack = validateDriverLicense({
    licenseNumber: 'V-19482711',
    expiryDate: '2029-05-01',
    fileName: 'licencia-frente.jpg',
    backFileName: '',
  });
  assert.ok(licMissingBack.backFileName);

  const licPdfRejected = validateDriverLicense({
    licenseNumber: 'V-19482711',
    expiryDate: '2029-05-01',
    fileName: 'licencia-frente.pdf',
    backFileName: 'licencia-reverso.pdf',
    frontMimeType: 'application/pdf',
    backMimeType: 'application/pdf',
  });
  assert.ok(licPdfRejected.fileName);
  assert.ok(licPdfRejected.backFileName);

  const licOk = validateDriverLicense({
    licenseNumber: 'V-19482711',
    expiryDate: '2029-05-01',
    fileName: 'licencia-frente.jpg',
    backFileName: 'licencia-reverso.png',
    frontMimeType: 'image/jpeg',
    backMimeType: 'image/png',
  });
  assert.equal(Object.keys(licOk).length, 0);

  const medOk = validateMedicalCert({
    medicalCertNumber: 'CM-88291',
    medicalExpiryDate: '2028-04-01',
    fileName: 'certificado-medico.jpg',
  });
  assert.equal(Object.keys(medOk).length, 0);
});

test('decoupled permissions allow Level 1 hosts to publish without Level 2 driving, while booking requires both', () => {
  assert.equal(canPublishVehicle('approved'), true);
  assert.equal(canPublishVehicle('pending_review'), false);
  assert.equal(canBookVehicle('approved', 'not_submitted'), false);
  assert.equal(canBookVehicle('approved', 'pending_review'), false);
  assert.equal(canBookVehicle('not_submitted', 'approved'), false);
  assert.equal(canBookVehicle('approved', 'approved'), true);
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

test('two-stage progress computes Level 1, Level 2, and combined completion accurately', () => {
  const initial = createInitialIdentityState('+58 412 555 1234');
  assert.equal(computeIdentityProgress(initial).percent, 0);
  assert.equal(computeLevel1Progress(initial).percent, 0);
  assert.equal(computeLevel2Progress(initial).percent, 0);

  const level1Complete = {
    ...initial,
    document: { ...initial.document, status: 'verificado' as const },
    selfie: { ...initial.selfie, status: 'verificado' as const },
  };
  assert.equal(computeLevel1Progress(level1Complete).overallStatus, 'verificado');
  assert.equal(computeLevel1Progress(level1Complete).percent, 100);
  assert.equal(computeLevel2Progress(level1Complete).overallStatus, 'pendiente');
  assert.equal(computeIdentityProgress(level1Complete).percent, 50);
  assert.equal(getInitials('Carlos Andrés Rojas'), 'CR');
});
