export type AuthProvider = 'google' | 'apple' | 'email';

import { getLocalTodayIso, type KycStatus } from '@ruedalo/types';

export type UserRole = 'conductor' | 'anfitrion' | 'ambos';

export type VerificationStatus = 'pendiente' | 'en_revision' | 'verificado';

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  role: UserRole;
  provider: AuthProvider;
  createdAt: string;
}

export interface SelfieCaptureMetadata {
  capture_source: 'live_camera';
  captured_at_iso: string;
  captured_at_local: string;
  timezone: string;
  camera_label: string;
  resolution: string;
  user_agent: string;
}

export interface IdentityDocumentStep {
  docType: 'Cédula' | 'Pasaporte';
  docNumber: string;
  expiryDate: string;
  fileName: string;
  status: VerificationStatus;
  updatedAt?: string;
}

export interface IdentitySelfieStep {
  selfieFileName: string;
  metadata?: SelfieCaptureMetadata;
  status: VerificationStatus;
  updatedAt?: string;
}

export interface DriverLicenseStep {
  licenseNumber: string;
  grade: '3er grado' | '4to grado' | '5to grado' | 'Internacional';
  expiryDate: string;
  fileName: string;
  backFileName: string;
  status: VerificationStatus;
  updatedAt?: string;
}

export interface MedicalCertStep {
  medicalCertNumber: string;
  medicalExpiryDate: string;
  fileName: string;
  status: VerificationStatus;
  updatedAt?: string;
}

export interface PhoneVerificationStep {
  phone: string;
  status: VerificationStatus;
  verifiedAt?: string;
}

export interface IdentityVerificationState {
  document: IdentityDocumentStep;
  selfie: IdentitySelfieStep;
  license: DriverLicenseStep;
  medicalCert: MedicalCertStep;
  phone: PhoneVerificationStep;
}

export type InsuranceOption = 'propia' | 'ruedalo';

export interface VehicleVerificationRecord {
  vehicleId: string;
  vehicleTitle: string;
  city: string;
  plateNumber: string;
  vinLastSix: string;
  ownershipDocName: string;
  circulationCardName: string;
  insuranceOption: InsuranceOption;
  insurerName: string;
  policyNumber: string;
  insuranceDocName: string;
  mileageKm: string;
  photosFront: string;
  photosRear: string;
  photosInterior: string;
  photosOdometer: string;
  status: VerificationStatus;
  submittedAt?: string;
}

export interface LoginFormInput {
  email: string;
  password: string;
}

export interface RegisterFormInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export interface ProgressSummary {
  completed: number;
  verifiedCount: number;
  total: number;
  percent: number;
  overallStatus: VerificationStatus;
}

export function createInitialIdentityState(phone = ''): IdentityVerificationState {
  return {
    document: {
      docType: 'Cédula',
      docNumber: '',
      expiryDate: '',
      fileName: '',
      status: 'pendiente',
    },
    selfie: {
      selfieFileName: '',
      status: 'pendiente',
    },
    license: {
      licenseNumber: '',
      grade: '3er grado',
      expiryDate: '',
      fileName: '',
      backFileName: '',
      status: 'pendiente',
    },
    medicalCert: {
      medicalCertNumber: '',
      medicalExpiryDate: '',
      fileName: '',
      status: 'pendiente',
    },
    phone: {
      phone,
      status: 'pendiente',
    },
  };
}

export function normalizeIdentityState(raw: unknown): IdentityVerificationState {
  const base = createInitialIdentityState();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<IdentityVerificationState>;
  return {
    document: { ...base.document, ...(obj.document ?? {}) },
    selfie: { ...base.selfie, ...(obj.selfie ?? {}) },
    license: { ...base.license, ...(obj.license ?? {}) },
    medicalCert: { ...base.medicalCert, ...(obj.medicalCert ?? {}) },
    phone: { ...base.phone, ...(obj.phone ?? {}) },
  };
}

/**
 * Permisos desacoplados por nivel (Tarea #192):
 * - Nivel 1 (Identidad: CI + Selfie en vivo) habilita publicar carros.
 * - Nivel 2 (Conducción: Licencia frente/reverso + Certificado médico) + Nivel 1 habilita alquilar.
 */
export function canPublishVehicle(identityStatus?: KycStatus | string | null): boolean {
  return identityStatus === 'approved';
}

export function canBookVehicle(
  identityStatus?: KycStatus | string | null,
  drivingStatus?: KycStatus | string | null
): boolean {
  return identityStatus === 'approved' && drivingStatus === 'approved';
}

export function isAllowedImageFile(fileName: string, mimeType?: string): boolean {
  const cleanMime = (mimeType ?? '').trim().toLowerCase();
  const cleanName = fileName.trim().toLowerCase();
  if (cleanMime === 'application/pdf' || cleanName.endsWith('.pdf')) {
    return false;
  }
  if (cleanMime) {
    return ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(cleanMime);
  }
  return /\.(jpe?g|png|webp)$/i.test(cleanName);
}

export function validateLoginForm(
  input: LoginFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(input.email.trim())) {
    errors.email = 'Ingresa un correo electrónico válido.';
  }

  if (input.password.length < 6) {
    errors.password = 'La contraseña debe tener al menos 6 caracteres.';
  }

  return errors;
}

export function validateRegisterForm(
  input: RegisterFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (input.fullName.trim().length < 3) {
    errors.fullName = 'Ingresa tu nombre y apellido completo.';
  }

  if (!emailPattern.test(input.email.trim())) {
    errors.email = 'Ingresa un correo electrónico válido.';
  }

  const digits = input.phone.replace(/\D/g, '');
  if (digits.length < 7) {
    errors.phone = 'Ingresa un número de teléfono válido.';
  }

  if (input.password.length < 6) {
    errors.password = 'La contraseña debe tener al menos 6 caracteres.';
  }

  if (input.confirmPassword !== input.password) {
    errors.confirmPassword = 'Las contraseñas no coinciden.';
  }

  return errors;
}

export function isPastExpiryDate(dateStr: string): boolean {
  if (!dateStr) return false;
  const todayISO = getLocalTodayIso();
  return dateStr < todayISO;
}

export function validateIdentityDocument(input: {
  docNumber: string;
  expiryDate: string;
  fileName: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.docNumber.trim().length < 5) {
    errors.docNumber = 'Ingresa un número de documento válido.';
  }
  if (!input.expiryDate) {
    errors.expiryDate = 'Indica la fecha de vencimiento.';
  } else if (isPastExpiryDate(input.expiryDate)) {
    errors.expiryDate = 'La fecha de vencimiento no puede ser anterior a la fecha actual.';
  }
  if (!input.fileName.trim()) {
    errors.fileName = 'Adjunta una imagen o PDF de tu documento.';
  }

  return errors;
}

export function validateIdentitySelfie(input: {
  selfieFileName: string;
  metadata?: SelfieCaptureMetadata | null;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!input.selfieFileName.trim()) {
    errors.selfieFileName = 'Debes tomar tu selfie en vivo con la cámara sosteniendo tu cédula.';
  } else if (
    !input.metadata ||
    input.metadata.capture_source !== 'live_camera' ||
    !input.metadata.captured_at_iso
  ) {
    errors.selfieFileName =
      'La selfie debe capturarse en vivo desde la cámara con metadatos de fecha y hora (no desde galería).';
  }

  return errors;
}

export function validateDriverLicense(input: {
  licenseNumber: string;
  expiryDate: string;
  fileName: string;
  backFileName: string;
  frontMimeType?: string;
  backMimeType?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.licenseNumber.trim().length < 5) {
    errors.licenseNumber = 'Ingresa el número de licencia vigente.';
  }
  if (!input.expiryDate) {
    errors.expiryDate = 'Indica la fecha de vencimiento de tu licencia.';
  } else if (isPastExpiryDate(input.expiryDate)) {
    errors.expiryDate = 'La fecha de vencimiento no puede ser anterior a la fecha actual.';
  }
  if (!input.fileName.trim()) {
    errors.fileName = 'Adjunta la foto frontal de tu licencia (imagen JPG, PNG o WebP).';
  } else if (!isAllowedImageFile(input.fileName, input.frontMimeType)) {
    errors.fileName = 'La foto frontal debe ser una imagen (JPG, PNG o WebP). No se acepta PDF.';
  }
  if (!input.backFileName.trim()) {
    errors.backFileName = 'Adjunta la foto del reverso de tu licencia (imagen JPG, PNG o WebP).';
  } else if (!isAllowedImageFile(input.backFileName, input.backMimeType)) {
    errors.backFileName = 'La foto del reverso debe ser una imagen (JPG, PNG o WebP). No se acepta PDF.';
  }

  return errors;
}

export function validateMedicalCert(input: {
  medicalCertNumber: string;
  medicalExpiryDate: string;
  fileName: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.medicalCertNumber.trim().length < 4) {
    errors.medicalCertNumber = 'Ingresa el número del certificado médico vial.';
  }
  if (!input.medicalExpiryDate) {
    errors.medicalExpiryDate = 'Indica la fecha de vencimiento.';
  } else if (isPastExpiryDate(input.medicalExpiryDate)) {
    errors.medicalExpiryDate = 'La fecha de vencimiento no puede ser anterior a la fecha actual.';
  }
  if (!input.fileName.trim()) {
    errors.fileName = 'Adjunta tu certificado médico vial vigente.';
  }

  return errors;
}

export function validateVehicleVerificationForm(input: {
  vehicleTitle: string;
  plateNumber: string;
  vinLastSix: string;
  ownershipDocName: string;
  circulationCardName: string;
  insuranceOption: InsuranceOption;
  insurerName: string;
  policyNumber: string;
  mileageKm: string;
  photosFront: string;
  photosRear: string;
  photosInterior: string;
  photosOdometer: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.vehicleTitle.trim().length < 3) {
    errors.vehicleTitle = 'Selecciona o indica el vehículo a verificar.';
  }
  if (input.plateNumber.trim().length < 5) {
    errors.plateNumber = 'Ingresa la placa del vehículo (ej. AB123CD).';
  }
  if (input.vinLastSix.trim().length < 6) {
    errors.vinLastSix = 'Ingresa los últimos 6 caracteres del serial/VIN.';
  }
  if (!input.ownershipDocName.trim()) {
    errors.ownershipDocName = 'Adjunta el título de propiedad o registro INTT.';
  }
  if (!input.circulationCardName.trim()) {
    errors.circulationCardName = 'Adjunta el carnet de circulación vigente.';
  }

  if (input.insuranceOption === 'propia') {
    if (input.insurerName.trim().length < 2) {
      errors.insurerName = 'Indica el nombre de tu aseguradora.';
    }
    if (input.policyNumber.trim().length < 4) {
      errors.policyNumber = 'Ingresa el número de póliza vigente.';
    }
  }

  const km = Number(input.mileageKm);
  if (Number.isNaN(km) || km < 0 || input.mileageKm.trim() === '') {
    errors.mileageKm = 'Indica el kilometraje actual del vehículo.';
  }

  if (
    !input.photosFront.trim() ||
    !input.photosRear.trim() ||
    !input.photosInterior.trim() ||
    !input.photosOdometer.trim()
  ) {
    errors.photos =
      'Adjunta las 4 fotos de inspección (frente, trasera, interior y odómetro).';
  }

  return errors;
}

function summarizeStatuses(statuses: VerificationStatus[]): ProgressSummary {
  const total = statuses.length;
  const completed = statuses.filter((s) => s !== 'pendiente').length;
  const verifiedCount = statuses.filter((s) => s === 'verificado').length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  let overallStatus: VerificationStatus = 'pendiente';
  if (verifiedCount === total && total > 0) {
    overallStatus = 'verificado';
  } else if (completed > 0) {
    overallStatus = 'en_revision';
  }

  return {
    completed,
    verifiedCount,
    total,
    percent,
    overallStatus,
  };
}

/** Nivel 1 (Identidad): Cédula + Selfie en vivo -> habilita publicar carros */
export function computeLevel1Progress(
  state: IdentityVerificationState
): ProgressSummary {
  return summarizeStatuses([state.document.status, state.selfie.status]);
}

/** Nivel 2 (Conducción): Licencia ambos lados + Certificado médico vial -> habilita alquilar */
export function computeLevel2Progress(
  state: IdentityVerificationState
): ProgressSummary {
  return summarizeStatuses([state.license.status, state.medicalCert.status]);
}

/** Progreso total combinado de las 2 etapas (4 requisitos documentales) */
export function computeIdentityProgress(
  state: IdentityVerificationState
): ProgressSummary {
  return summarizeStatuses([
    state.document.status,
    state.selfie.status,
    state.license.status,
    state.medicalCert.status,
  ]);
}

export function getStatusLabel(status: VerificationStatus): string {
  switch (status) {
    case 'verificado':
      return 'Verificado';
    case 'en_revision':
      return 'En revisión (< 24 h)';
    case 'pendiente':
    default:
      return 'Pendiente';
  }
}

export function getProviderLabel(provider: AuthProvider): string {
  switch (provider) {
    case 'google':
      return 'Google';
    case 'apple':
      return 'Apple';
    case 'email':
    default:
      return 'Correo electrónico';
  }
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
