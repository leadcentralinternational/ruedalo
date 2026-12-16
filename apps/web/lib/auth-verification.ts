export type AuthProvider = 'google' | 'apple' | 'email';

import { getLocalTodayIso } from '@ruedalo/types';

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

export interface IdentityDocumentStep {
  docType: 'Cédula' | 'Pasaporte';
  docNumber: string;
  expiryDate: string;
  fileName: string;
  status: VerificationStatus;
  updatedAt?: string;
}

export interface DriverLicenseStep {
  licenseNumber: string;
  grade: '3er grado' | '4to grado' | '5to grado' | 'Internacional';
  expiryDate: string;
  fileName: string;
  status: VerificationStatus;
  updatedAt?: string;
}

export interface MedicalSelfieStep {
  medicalCertNumber: string;
  medicalExpiryDate: string;
  selfieFileName: string;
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
  license: DriverLicenseStep;
  medicalSelfie: MedicalSelfieStep;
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
    license: {
      licenseNumber: '',
      grade: '3er grado',
      expiryDate: '',
      fileName: '',
      status: 'pendiente',
    },
    medicalSelfie: {
      medicalCertNumber: '',
      medicalExpiryDate: '',
      selfieFileName: '',
      status: 'pendiente',
    },
    phone: {
      phone,
      status: 'pendiente',
    },
  };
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

export function validateDriverLicense(input: {
  licenseNumber: string;
  expiryDate: string;
  fileName: string;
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
    errors.fileName = 'Adjunta una foto legible de tu licencia.';
  }

  return errors;
}

export function validateMedicalSelfie(input: {
  medicalCertNumber: string;
  medicalExpiryDate: string;
  selfieFileName: string;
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
  if (!input.selfieFileName.trim()) {
    errors.selfieFileName = 'Adjunta o captura una selfie sosteniendo tu documento.';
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

export function computeIdentityProgress(
  state: IdentityVerificationState
): ProgressSummary {
  const statuses: VerificationStatus[] = [
    state.phone.status,
    state.document.status,
    state.license.status,
    state.medicalSelfie.status,
  ];
  const total = statuses.length;
  const completed = statuses.filter((s) => s !== 'pendiente').length;
  const verifiedCount = statuses.filter((s) => s === 'verificado').length;
  const percent = Math.round((completed / total) * 100);

  let overallStatus: VerificationStatus = 'pendiente';
  if (verifiedCount === total) {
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
