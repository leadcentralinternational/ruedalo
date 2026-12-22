export type AdminRole = 'superadmin' | 'verifier' | 'operator';

export type UserMode = 'conductor' | 'anfitrion' | 'ambos';

export type KycStatus =
  | 'not_submitted'
  | 'pending_review'
  | 'approved'
  | 'rejected';

export type VehicleStatus =
  | 'draft'
  | 'pending_review'
  | 'price_pending_host'
  | 'approved'
  | 'paused'
  | 'rejected'
  | 'suspended';

export type BookingStatus =
  | 'requested'
  | 'pending_payment'
  | 'payment_under_review'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'disputed'
  | 'closed'
  | 'cancelled'
  | 'rejected'
  | 'expired';

export const SUPABASE_PRIVATE_BUCKETS = {
  KYC: 'kyc-documents',
  KYV: 'kyv-documents',
  PAYMENT_RECEIPTS: 'payment-receipts',
  TRIP_INSPECTIONS: 'trip-inspections',
  CONTRACTS: 'contracts',
} as const;

export const R2_PUBLIC_BUCKET = 'rentalo-vehicle-photos' as const;

export interface HealthCheckResult {
  ok: boolean;
  service: 'web' | 'admin' | 'mobile';
  postgres: 'connected' | 'error' | 'unconfigured';
  storage: 'configured' | 'partial';
  timestamp: string;
  detail?: string;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  id_front: 'Documento de identidad (Cédula o Pasaporte)',
  id_back: 'Documento de identidad (Reverso)',
  selfie_with_id: 'Selfie en vivo con documento de identidad',
  license_front: 'Licencia de conducir vigente (Frontal)',
  license_back: 'Licencia de conducir vigente (Reverso)',
  medical_cert: 'Certificado médico vial vigente',
  ownership_title: 'Título de propiedad / Registro INTT',
  rcv_policy: 'Póliza RCV / Seguro vigente',
  power_of_attorney: 'Poder notariado',
};

export function getDocTypeLabel(docType: string): string {
  return DOC_TYPE_LABELS[docType] ?? docType;
}

/**
 * Devuelve la fecha local actual en formato YYYY-MM-DD (evita desfase UTC en Venezuela UTC-4).
 */
export function getLocalTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calcula la edad en años desde una fecha ISO YYYY-MM-DD usando calendario local.
 */
export function calculateAgeFromIsoDate(isoDate: string, now: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return Number.NaN;
  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]) - 1;
  const birthDay = Number(match[3]);
  let age = now.getFullYear() - birthYear;
  const monthDiff = now.getMonth() - birthMonth;
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birthDay)) {
    age -= 1;
  }
  return age;
}
