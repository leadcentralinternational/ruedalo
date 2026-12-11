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
