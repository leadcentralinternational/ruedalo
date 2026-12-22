import {
  calculateTripPricing,
  type PaymentMethod,
  type ProtectionPlanId,
  type Vehicle,
  type VehicleCategory,
} from './rental-logic';
import type { UserMode } from '@ruedalo/types';
export type UserRole = UserMode;
export type VerificationStatus = 'pendiente' | 'en_revision' | 'verificado';

export type AdminSectionId =
  | 'resumen'
  | 'reservas'
  | 'flota'
  | 'verificaciones'
  | 'usuarios'
  | 'finanzas'
  | 'configuracion';

export type AdminBookingStatus =
  | 'Confirmada'
  | 'En curso'
  | 'Completada'
  | 'Incidencia'
  | 'Cancelada';

export type DepositStatus = 'En custodia' | 'Reembolsado' | 'Retenido';

export type PayoutStatus = 'Pendiente' | 'Liquidado' | 'Retenido';

export type FleetOperationalStatus =
  | 'Activo'
  | 'En revisión'
  | 'Pausado'
  | 'Mantenimiento';

export type AdminDecisionStatus = VerificationStatus | 'rechazado';

export interface AdminBooking {
  id: string;
  code: string;
  vehicleId: string;
  vehicleTitle: string;
  vehicleImage: string;
  city: string;
  hostName: string;
  driverName: string;
  driverEmail: string;
  driverPhone: string;
  driverLicense: string;
  startDate: string;
  endDate: string;
  days: number;
  dailyRate: number;
  protectionPlan: ProtectionPlanId;
  paymentMethod: PaymentMethod;
  baseSubtotal: number;
  protectionTotal: number;
  serviceFee: number;
  hostPayoutAmount: number;
  platformRevenue: number;
  tripTotal: number;
  refundableDeposit: number;
  totalDueNow: number;
  status: AdminBookingStatus;
  depositStatus: DepositStatus;
  payoutStatus: PayoutStatus;
  payoutReference?: string;
  incidentNote?: string;
  createdAt: string;
}

export interface AdminVehicle extends Vehicle {
  plateNumber: string;
  operationalStatus: FleetOperationalStatus;
  documentStatus: AdminDecisionStatus;
  insuranceProvider: string;
  monthlyRevenueUsd: number;
}

export interface KycReviewItem {
  id: string;
  entityId?: string;
  kind: 'identidad' | 'conduccion' | 'vehiculo';
  applicantName: string;
  applicantEmail: string;
  city: string;
  roleLabel: string;
  subjectTitle: string;
  documentCode: string;
  expiryDate: string;
  submittedAt: string;
  status: AdminDecisionStatus;
  dailyRateUsd?: number;
  reviewerNote?: string;
  checklist: {
    id?: string;
    label: string;
    value: string;
    docStatus?: string;
    reviewerNote?: string;
    expiresAt?: string;
    metadata?: {
      capture_source?: string;
      captured_at_iso?: string;
      captured_at_local?: string;
      timezone?: string;
      camera_label?: string;
      resolution?: string;
    } | null;
    fileName: string;
    bucket?: string;
    storagePath?: string;
  }[];
}

export interface AdminUserRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  role: UserRole;
  kycStatus: AdminDecisionStatus;
  identityStatus?: AdminDecisionStatus;
  drivingStatus?: AdminDecisionStatus;
  accountStatus: 'Activa' | 'Suspendida';
  tripsCompleted: number;
  vehiclesCount: number;
  totalVolumeUsd: number;
  joinedAt: string;
}

export interface PlatformSettings {
  hostSharePercent: number;
  driverServiceFeePercent: number;
  standardProtectionDaily: number;
  totalProtectionDaily: number;
  autoApproveVerifiedHosts: boolean;
  escrowReleaseHours: number;
  enabledCities: string[];
  enabledPayments: PaymentMethod[];
}

export interface TimeSeriesPoint {
  label: string;
  gmvUsd: number;
  platformRevenueUsd: number;
  bookingsCount: number;
}

export interface DashboardKpis {
  totalGmvUsd: number;
  platformRevenueUsd: number;
  activeBookingsCount: number;
  completedBookingsCount: number;
  incidentsCount: number;
  pendingVerificationsCount: number;
  escrowHeldUsd: number;
  pendingPayoutsUsd: number;
  activeFleetCount: number;
  totalFleetCount: number;
  occupancyPercent: number;
}

export interface CityMetric {
  city: string;
  vehiclesCount: number;
  bookingsCount: number;
  gmvUsd: number;
  sharePercent: number;
}

export interface PaymentMethodMetric {
  method: PaymentMethod;
  count: number;
  amountUsd: number;
  sharePercent: number;
}

export interface AdminVehicleFormInput {
  brand: string;
  model: string;
  year: string;
  plateNumber: string;
  city: string;
  category: Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>;
  dailyRate: string;
  depositAmount: string;
  hostName: string;
  insuranceProvider: string;
  airportDelivery: boolean;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  hostSharePercent: 80,
  driverServiceFeePercent: 8,
  standardProtectionDaily: 12,
  totalProtectionDaily: 22,
  autoApproveVerifiedHosts: true,
  escrowReleaseHours: 24,
  enabledCities: [
    'Caracas',
    'Aeropuerto Maiquetía',
    'Isla de Margarita',
    'Lechería',
    'Valencia',
  ],
  enabledPayments: ['Tarjeta', 'Zelle', 'Binance Pay', 'Pago Móvil'],
};

export function formatCurrencyUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `$${safe.toLocaleString('en-US')}`;
}

export function computeDashboardKpis(params: {
  bookings: AdminBooking[];
  vehicles: AdminVehicle[];
  verifications: KycReviewItem[];
}): DashboardKpis {
  const { bookings, vehicles, verifications } = params;

  const nonCanceled = bookings.filter((b) => b.status !== 'Cancelada');
  const totalGmvUsd = nonCanceled.reduce((sum, b) => sum + b.tripTotal, 0);
  const platformRevenueUsd = nonCanceled.reduce(
    (sum, b) => sum + b.platformRevenue,
    0
  );

  const activeBookingsCount = bookings.filter(
    (b) => b.status === 'Confirmada' || b.status === 'En curso'
  ).length;
  const completedBookingsCount = bookings.filter(
    (b) => b.status === 'Completada'
  ).length;
  const incidentsCount = bookings.filter((b) => b.status === 'Incidencia').length;

  const pendingVerificationsCount = verifications.filter(
    (v) => v.status === 'en_revision' || v.status === 'pendiente'
  ).length;

  const escrowHeldUsd = bookings
    .filter((b) => b.depositStatus === 'En custodia')
    .reduce((sum, b) => sum + b.refundableDeposit, 0);

  const pendingPayoutsUsd = bookings
    .filter((b) => b.status !== 'Cancelada' && b.payoutStatus === 'Pendiente')
    .reduce((sum, b) => sum + b.hostPayoutAmount, 0);

  const activeFleetCount = vehicles.filter(
    (v) => v.operationalStatus === 'Activo'
  ).length;
  const totalFleetCount = vehicles.length;

  const bookedVehicleIds = new Set(
    bookings
      .filter((b) => b.status === 'En curso' || b.status === 'Confirmada')
      .map((b) => b.vehicleId)
  );
  const occupancyPercent =
    activeFleetCount > 0
      ? Math.min(100, Math.round((bookedVehicleIds.size / activeFleetCount) * 100))
      : 0;

  return {
    totalGmvUsd,
    platformRevenueUsd,
    activeBookingsCount,
    completedBookingsCount,
    incidentsCount,
    pendingVerificationsCount,
    escrowHeldUsd,
    pendingPayoutsUsd,
    activeFleetCount,
    totalFleetCount,
    occupancyPercent,
  };
}

export function computeCityMetrics(
  bookings: AdminBooking[],
  vehicles: AdminVehicle[]
): CityMetric[] {
  const cityMap = new Map<
    string,
    { vehiclesCount: number; bookingsCount: number; gmvUsd: number }
  >();

  for (const v of vehicles) {
    const entry = cityMap.get(v.city) ?? {
      vehiclesCount: 0,
      bookingsCount: 0,
      gmvUsd: 0,
    };
    entry.vehiclesCount += 1;
    cityMap.set(v.city, entry);
  }

  for (const b of bookings) {
    if (b.status === 'Cancelada') continue;
    const entry = cityMap.get(b.city) ?? {
      vehiclesCount: 0,
      bookingsCount: 0,
      gmvUsd: 0,
    };
    entry.bookingsCount += 1;
    entry.gmvUsd += b.tripTotal;
    cityMap.set(b.city, entry);
  }

  const totalGmv = Array.from(cityMap.values()).reduce(
    (sum, item) => sum + item.gmvUsd,
    0
  );

  return Array.from(cityMap.entries())
    .map(([city, data]) => ({
      city,
      vehiclesCount: data.vehiclesCount,
      bookingsCount: data.bookingsCount,
      gmvUsd: data.gmvUsd,
      sharePercent:
        totalGmv > 0 ? Math.round((data.gmvUsd / totalGmv) * 100) : 0,
    }))
    .sort((a, b) => b.gmvUsd - a.gmvUsd || b.vehiclesCount - a.vehiclesCount);
}

export function computePaymentMethodMetrics(
  bookings: AdminBooking[]
): PaymentMethodMetric[] {
  const methods: PaymentMethod[] = [
    'Zelle',
    'Tarjeta',
    'Binance Pay',
    'Pago Móvil',
  ];
  const valid = bookings.filter((b) => b.status !== 'Cancelada');
  const totalAmount = valid.reduce((sum, b) => sum + b.tripTotal, 0);

  return methods
    .map((method) => {
      const matching = valid.filter((b) => b.paymentMethod === method);
      const amountUsd = matching.reduce((sum, b) => sum + b.tripTotal, 0);
      return {
        method,
        count: matching.length,
        amountUsd,
        sharePercent:
          totalAmount > 0 ? Math.round((amountUsd / totalAmount) * 100) : 0,
      };
    })
    .sort((a, b) => b.amountUsd - a.amountUsd);
}

export function filterAdminBookings(
  bookings: AdminBooking[],
  filters: {
    query: string;
    status: 'Todas' | AdminBookingStatus;
    city: string;
  }
): AdminBooking[] {
  const q = filters.query.trim().toLowerCase();
  return bookings.filter((b) => {
    if (filters.status !== 'Todas' && b.status !== filters.status) return false;
    if (filters.city && filters.city !== 'Todas' && b.city !== filters.city) {
      return false;
    }
    if (q.length > 0) {
      const hay = [
        b.code,
        b.vehicleTitle,
        b.driverName,
        b.driverEmail,
        b.hostName,
        b.city,
        b.paymentMethod,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterAdminVehicles(
  vehicles: AdminVehicle[],
  filters: {
    query: string;
    category: 'Todos' | Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>;
    status: 'Todos' | FleetOperationalStatus;
  }
): AdminVehicle[] {
  const q = filters.query.trim().toLowerCase();
  return vehicles.filter((v) => {
    if (filters.category !== 'Todos' && v.category !== filters.category) {
      return false;
    }
    if (
      filters.status !== 'Todos' &&
      v.operationalStatus !== filters.status
    ) {
      return false;
    }
    if (q.length > 0) {
      const hay = [
        v.title,
        v.brand,
        v.model,
        v.plateNumber,
        v.hostName,
        v.city,
        v.category,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function transitionBookingStatus(
  booking: AdminBooking,
  action: 'start' | 'complete_release' | 'flag_incident' | 'cancel',
  note?: string
): AdminBooking {
  switch (action) {
    case 'start':
      return {
        ...booking,
        status: 'En curso',
        depositStatus: 'En custodia',
      };
    case 'complete_release':
      return {
        ...booking,
        status: 'Completada',
        depositStatus: 'Reembolsado',
        incidentNote: undefined,
      };
    case 'flag_incident':
      return {
        ...booking,
        status: 'Incidencia',
        depositStatus: 'Retenido',
        payoutStatus: 'Retenido',
        incidentNote:
          note?.trim() || 'Incidencia registrada en inspección de retorno.',
      };
    case 'cancel':
      return {
        ...booking,
        status: 'Cancelada',
        depositStatus: 'Reembolsado',
        payoutStatus: 'Retenido',
      };
    default:
      return booking;
  }
}

export function buildAdminBookingRecord(params: {
  vehicle: AdminVehicle;
  driverName: string;
  driverEmail: string;
  driverPhone: string;
  driverLicense: string;
  startDate: string;
  endDate: string;
  days: number;
  protectionPlan: ProtectionPlanId;
  paymentMethod: PaymentMethod;
  hostSharePercent: number;
  code: string;
}): AdminBooking {
  const pricing = calculateTripPricing({
    dailyRate: params.vehicle.dailyRate,
    days: params.days,
    protectionPlan: params.protectionPlan,
    depositAmount: params.vehicle.depositAmount,
  });

  const hostRatio = Math.max(0.5, Math.min(0.95, params.hostSharePercent / 100));
  const hostPayoutAmount = Math.round(pricing.baseSubtotal * hostRatio);
  const platformRevenue = Math.max(0, pricing.tripTotal - hostPayoutAmount);

  return {
    id: `adm-bk-${Date.now()}`,
    code: params.code,
    vehicleId: params.vehicle.id,
    vehicleTitle: params.vehicle.title,
    vehicleImage: params.vehicle.imageUrl,
    city: params.vehicle.city,
    hostName: params.vehicle.hostName,
    driverName: params.driverName.trim(),
    driverEmail: params.driverEmail.trim().toLowerCase(),
    driverPhone: params.driverPhone.trim(),
    driverLicense: params.driverLicense.trim().toUpperCase(),
    startDate: params.startDate,
    endDate: params.endDate,
    days: pricing.days,
    dailyRate: params.vehicle.dailyRate,
    protectionPlan: params.protectionPlan,
    paymentMethod: params.paymentMethod,
    baseSubtotal: pricing.baseSubtotal,
    protectionTotal: pricing.protectionTotal,
    serviceFee: pricing.serviceFee,
    hostPayoutAmount,
    platformRevenue,
    tripTotal: pricing.tripTotal,
    refundableDeposit: pricing.refundableDeposit,
    totalDueNow: pricing.totalDueNow,
    status: 'Confirmada',
    depositStatus: 'En custodia',
    payoutStatus: 'Pendiente',
    createdAt: new Date().toISOString(),
  };
}

export function validateAdminVehicleForm(
  form: AdminVehicleFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (form.brand.trim().length < 2) {
    errors.brand = 'Indica la marca del vehículo.';
  }
  if (form.model.trim().length < 2) {
    errors.model = 'Indica el modelo del vehículo.';
  }
  const yearNum = Number(form.year);
  if (!Number.isInteger(yearNum) || yearNum < 2012 || yearNum > 2027) {
    errors.year = 'Ingresa un año válido entre 2012 y 2027.';
  }
  if (form.plateNumber.trim().length < 5) {
    errors.plateNumber = 'Ingresa la placa (ej. AB123CD).';
  }
  if (form.city.trim().length < 2) {
    errors.city = 'Selecciona la ciudad operativa.';
  }
  const rateNum = Number(form.dailyRate);
  if (Number.isNaN(rateNum) || rateNum < 20 || rateNum > 600) {
    errors.dailyRate = 'La tarifa diaria debe estar entre $20 y $600.';
  }
  const depositNum = Number(form.depositAmount);
  if (Number.isNaN(depositNum) || depositNum < 50 || depositNum > 1500) {
    errors.depositAmount = 'El depósito debe estar entre $50 y $1,500.';
  }
  if (form.hostName.trim().length < 3) {
    errors.hostName = 'Indica el nombre completo del anfitrión.';
  }
  if (form.insuranceProvider.trim().length < 2) {
    errors.insuranceProvider = 'Indica la aseguradora o cobertura RUEDALO.';
  }

  return errors;
}

export function validatePlatformSettings(
  settings: PlatformSettings
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (
    Number.isNaN(settings.hostSharePercent) ||
    settings.hostSharePercent < 50 ||
    settings.hostSharePercent > 95
  ) {
    errors.hostSharePercent =
      'El porcentaje para anfitriones debe estar entre 50% y 95%.';
  }
  if (
    Number.isNaN(settings.driverServiceFeePercent) ||
    settings.driverServiceFeePercent < 0 ||
    settings.driverServiceFeePercent > 25
  ) {
    errors.driverServiceFeePercent =
      'La tarifa de servicio debe estar entre 0% y 25%.';
  }
  if (
    Number.isNaN(settings.escrowReleaseHours) ||
    settings.escrowReleaseHours < 1 ||
    settings.escrowReleaseHours > 168
  ) {
    errors.escrowReleaseHours =
      'El plazo de liberación de garantía debe ser entre 1 y 168 horas.';
  }
  if (settings.enabledCities.length === 0) {
    errors.enabledCities = 'Mantén al menos una ciudad activa.';
  }
  if (settings.enabledPayments.length === 0) {
    errors.enabledPayments = 'Mantén al menos un método de pago habilitado.';
  }

  return errors;
}

export function serializeBookingsToCsv(bookings: AdminBooking[]): string {
  const headers = [
    'Codigo',
    'Vehiculo',
    'Ciudad',
    'Conductor',
    'Anfitrion',
    'Inicio',
    'Fin',
    'Dias',
    'MetodoPago',
    'TotalViajeUSD',
    'PagoAnfitrionUSD',
    'IngresoRuedaloUSD',
    'DepositoUSD',
    'EstadoReserva',
    'EstadoDeposito',
    'EstadoLiquidacion',
  ];

  const escapeCell = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = bookings.map((b) =>
    [
      b.code,
      b.vehicleTitle,
      b.city,
      b.driverName,
      b.hostName,
      b.startDate,
      b.endDate,
      b.days,
      b.paymentMethod,
      b.tripTotal,
      b.hostPayoutAmount,
      b.platformRevenue,
      b.refundableDeposit,
      b.status,
      b.depositStatus,
      b.payoutStatus,
    ]
      .map(escapeCell)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}
