export type VehicleCategory =
  | 'Todos'
  | 'SUV'
  | 'Sedán'
  | 'Eléctricos'
  | '4x4'
  | 'Deportivos'
  | 'Aeropuerto';

export type TransmissionType = 'Automático' | 'Sincrónico';

export type BaseFuelType = 'Gasolina' | 'Gasoil' | 'Gas' | 'Eléctrico';

export const BASE_FUEL_OPTIONS: readonly BaseFuelType[] = [
  'Gasolina',
  'Gasoil',
  'Gas',
  'Eléctrico',
] as const;

export type FuelType =
  | BaseFuelType
  | 'Híbrido'
  | `Híbrido (${BaseFuelType} / ${BaseFuelType})`;

export function formatHybridFuel(
  primary: BaseFuelType,
  secondary: BaseFuelType
): FuelType {
  return `Híbrido (${primary} / ${secondary})`;
}

export function normalizeFuelType(raw: string | null | undefined): FuelType {
  const value = (raw ?? '').trim();
  if (!value) return 'Gasolina';
  const lower = value.toLowerCase();
  if (lower.startsWith('híbrido (') || lower.startsWith('hibrido (')) {
    const inside = value.slice(value.indexOf('(') + 1, value.lastIndexOf(')'));
    const parts = inside
      .split('/')
      .map((p) => p.trim())
      .map((p) => normalizeFuelType(p))
      .filter((p): p is BaseFuelType =>
        (BASE_FUEL_OPTIONS as readonly string[]).includes(p)
      );
    if (parts.length >= 2 && parts[0] !== parts[1]) {
      return formatHybridFuel(parts[0], parts[1]);
    }
    return 'Híbrido';
  }
  if (lower.includes('híbr') || lower.includes('hybr')) return 'Híbrido';
  if (lower.includes('gasoil') || lower.includes('diésel') || lower.includes('diesel')) {
    return 'Gasoil';
  }
  if (lower === 'gas' || lower === 'gnv' || lower === 'glp' || lower.includes('gas natural')) {
    return 'Gas';
  }
  if (lower.includes('eléctr') || lower.includes('electr')) return 'Eléctrico';
  return 'Gasolina';
}

/**
 * Resuelve la URL renderizable de una foto de vehículo almacenada en R2.
 * Nunca devuelve imágenes hardcodeadas de stock: si no existe un objeto real devuelve null.
 */
export function resolveVehiclePhotoUrl(
  publicUrl?: string | null,
  objectKey?: string | null
): string | null {
  const rawUrl = (publicUrl ?? '').trim();
  const rawKey = (objectKey ?? '').trim().replace(/^\/+/, '');

  if (rawUrl.startsWith('/api/storage/r2-image/')) {
    return rawUrl;
  }
  if (
    (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) &&
    !rawUrl.includes('example.com')
  ) {
    return rawUrl;
  }
  if (rawKey.startsWith('vehicles/')) {
    return `/api/storage/r2-image/${rawKey}`;
  }
  if (rawUrl.startsWith('vehicles/')) {
    return `/api/storage/r2-image/${rawUrl}`;
  }
  return null;
}

export type ProtectionPlanId = 'basica' | 'estandar' | 'total';

export type PaymentMethod = 'Tarjeta' | 'Zelle' | 'Binance Pay' | 'Pago Móvil' | 'Stripe';

export type SortOption = 'recomendados' | 'precio_asc' | 'precio_desc' | 'rating';

export interface Vehicle {
  id: string;
  title: string;
  brand: string;
  model: string;
  year: number;
  category: Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>;
  city: string;
  airportDelivery: boolean;
  dailyRate: number;
  depositAmount: number;
  rating: number;
  tripsCount: number;
  seats: number;
  transmission: TransmissionType;
  fuel: FuelType;
  mileagePolicy: string;
  imageUrl: string;
  images?: string[];
  hostName: string;
  hostId?: string;
  hostTrips: number;
  hostResponseMinutes: number;
  instantBook: boolean;
  description: string;
  features: string[];
  pickupZone: string;
  isUserListed?: boolean;
}

export interface SearchFilters {
  query: string;
  category: VehicleCategory;
  sortBy: SortOption;
  favoritesOnly: boolean;
  favoriteIds: string[];
}

export interface TripPricingInput {
  dailyRate: number;
  days: number;
  protectionPlan: ProtectionPlanId;
  depositAmount: number;
}

export interface TripPricingBreakdown {
  days: number;
  baseSubtotal: number;
  protectionDailyRate: number;
  protectionTotal: number;
  serviceFee: number;
  refundableDeposit: number;
  tripTotal: number;
  totalDueNow: number;
}

export interface BookingRecord {
  id: string;
  code: string;
  vehicleId: string;
  vehicleTitle: string;
  vehicleImage: string;
  city: string;
  hostName: string;
  hostId?: string;
  pickupZone: string;
  startDate: string;
  endDate: string;
  days: number;
  protectionPlan: ProtectionPlanId;
  paymentMethod: PaymentMethod;
  driverName: string;
  driverEmail: string;
  driverPhone: string;
  driverLicense: string;
  tripTotal: number;
  refundableDeposit: number;
  totalDueNow: number;
  status: 'Confirmada' | 'Cancelada';
  createdAt: string;
}

export interface BookingFormInput {
  driverName: string;
  driverEmail: string;
  driverPhone: string;
  driverLicense: string;
  startDate: string;
  endDate: string;
}

export interface HostListingFormInput {
  brand: string;
  model: string;
  year: string;
  city: string;
  category: Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>;
  transmission: TransmissionType;
  fuel: FuelType;
  dailyRate: string;
  seats: string;
  airportDelivery: boolean;
  hostName: string;
  hostId?: string;
  hostPhone: string;
  description: string;
}

export interface HostEarningsResult {
  grossMonthly: number;
  platformFeeMonthly: number;
  netMonthly: number;
  netAnnual: number;
}

export const PROTECTION_PLANS: Record<
  ProtectionPlanId,
  { id: ProtectionPlanId; label: string; dailyRate: number; summary: string }
> = {
  basica: {
    id: 'basica',
    label: 'Básica',
    dailyRate: 0,
    summary: 'Incluida · Responsabilidad civil y asistencia vial 24/7',
  },
  estandar: {
    id: 'estandar',
    label: 'Estándar',
    dailyRate: 12,
    summary: '+$12/día · Cobertura ampliada con deducible reducido',
  },
  total: {
    id: 'total',
    label: 'Total',
    dailyRate: 22,
    summary: '+$22/día · Cero deducible y reposición inmediata',
  },
};

export function calculateTripDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 0;
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function calculateTripPricing(
  input: TripPricingInput
): TripPricingBreakdown {
  const safeDays = Math.max(1, Math.floor(input.days));
  const dailyRate = Math.max(0, input.dailyRate);
  const protectionDailyRate =
    PROTECTION_PLANS[input.protectionPlan]?.dailyRate ?? 0;

  const baseSubtotal = dailyRate * safeDays;
  const protectionTotal = protectionDailyRate * safeDays;
  const serviceFee = Math.round(baseSubtotal * 0.08);
  const tripTotal = baseSubtotal + protectionTotal + serviceFee;
  const refundableDeposit = Math.max(0, input.depositAmount);
  const totalDueNow = tripTotal + refundableDeposit;

  return {
    days: safeDays,
    baseSubtotal,
    protectionDailyRate,
    protectionTotal,
    serviceFee,
    refundableDeposit,
    tripTotal,
    totalDueNow,
  };
}

export function calculateHostEarnings(params: {
  dailyRate: number;
  daysPerMonth: number;
  hostShare?: number;
}): HostEarningsResult {
  const rate = Math.max(0, params.dailyRate);
  const days = Math.max(0, Math.min(31, params.daysPerMonth));
  const hostShare = params.hostShare ?? 0.8;

  const grossMonthly = Math.round(rate * days);
  const netMonthly = Math.round(grossMonthly * hostShare);
  const platformFeeMonthly = grossMonthly - netMonthly;
  const netAnnual = netMonthly * 12;

  return {
    grossMonthly,
    platformFeeMonthly,
    netMonthly,
    netAnnual,
  };
}

export function filterAndSortVehicles(
  vehicles: Vehicle[],
  filters: SearchFilters
): Vehicle[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  const filtered = vehicles.filter((vehicle) => {
    if (filters.favoritesOnly && !filters.favoriteIds.includes(vehicle.id)) {
      return false;
    }

    if (filters.category === 'Aeropuerto') {
      if (!vehicle.airportDelivery) return false;
    } else if (
      filters.category !== 'Todos' &&
      vehicle.category !== filters.category
    ) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = [
        vehicle.city,
        vehicle.title,
        vehicle.brand,
        vehicle.model,
        vehicle.category,
        vehicle.pickupZone,
        vehicle.airportDelivery ? 'aeropuerto maiquetia entrega' : '',
      ]
        .join(' ')
        .toLowerCase();
      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  switch (filters.sortBy) {
    case 'precio_asc':
      sorted.sort((a, b) => a.dailyRate - b.dailyRate);
      break;
    case 'precio_desc':
      sorted.sort((a, b) => b.dailyRate - a.dailyRate);
      break;
    case 'rating':
      sorted.sort((a, b) => b.rating - a.rating || b.tripsCount - a.tripsCount);
      break;
    case 'recomendados':
    default:
      sorted.sort((a, b) => {
        if (a.isUserListed && !b.isUserListed) return -1;
        if (!a.isUserListed && b.isUserListed) return 1;
        return b.tripsCount - a.tripsCount;
      });
      break;
  }

  return sorted;
}

export function validateBookingForm(
  form: BookingFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (form.driverName.trim().length < 3) {
    errors.driverName = 'Ingresa tu nombre y apellido completo.';
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(form.driverEmail.trim())) {
    errors.driverEmail = 'Ingresa un correo electrónico válido.';
  }

  const phoneDigits = form.driverPhone.replace(/\D/g, '');
  if (phoneDigits.length < 7) {
    errors.driverPhone = 'Ingresa un número de teléfono válido.';
  }

  if (form.driverLicense.trim().length < 5) {
    errors.driverLicense = 'Ingresa tu número de licencia o documento.';
  }

  const days = calculateTripDays(form.startDate, form.endDate);
  if (days < 1) {
    errors.dates = 'La fecha de devolución debe ser posterior al retiro.';
  }

  return errors;
}

export function validateHostListingForm(
  form: HostListingFormInput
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
    errors.year = 'El año debe estar entre 2012 y 2027.';
  }

  if (form.city.trim().length < 2) {
    errors.city = 'Selecciona o escribe la ciudad.';
  }

  const rateNum = Number(form.dailyRate);
  if (Number.isNaN(rateNum) || rateNum < 10 || rateNum > 1000) {
    errors.dailyRate = 'La tarifa diaria debe estar entre $10 y $1000.';
  }

  if (form.hostName.trim().length < 3) {
    errors.hostName = 'Ingresa el nombre del propietario.';
  }

  const phoneDigits = form.hostPhone.replace(/\D/g, '');
  if (phoneDigits.length < 7) {
    errors.hostPhone = 'Ingresa un teléfono de contacto válido.';
  }

  if (form.description.trim().length < 15) {
    errors.description = 'Agrega una breve descripción (mínimo 15 caracteres).';
  }

  return errors;
}

export function generateBookingCode(): string {
  const randomDigits = Math.floor(100000 + Math.random() * 900000);
  return `RN-${randomDigits}`;
}

export function getDefaultTripDates(): { startDate: string; endDate: string } {
  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() + 2);
  const end = new Date(start);
  end.setDate(start.getDate() + 3);

  const toIso = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  return {
    startDate: toIso(start),
    endDate: toIso(end),
  };
}

/**
 * Verifica disponibilidad de un vehículo considerando un margen de seguridad
 * de `bufferDays` (por defecto 2 días) después de la fecha de devolución de cada reserva.
 */
export function isVehicleAvailableWithBuffer(
  bookedRanges: { start: string; end: string }[],
  requestedStart: string,
  requestedEnd: string,
  bufferDays = 2
): boolean {
  if (!requestedStart || !requestedEnd) return true;
  const reqStartMs = new Date(`${requestedStart}T00:00:00Z`).getTime();
  const reqEndMs = new Date(`${requestedEnd}T00:00:00Z`).getTime();
  if (Number.isNaN(reqStartMs) || Number.isNaN(reqEndMs) || reqEndMs <= reqStartMs) {
    return true;
  }

  const bufferMs = bufferDays * 86_400_000;
  return !bookedRanges.some((range) => {
    const bStart = new Date(range.start).getTime();
    const bEndWithBuffer = new Date(range.end).getTime() + bufferMs;
    if (Number.isNaN(bStart) || Number.isNaN(bEndWithBuffer)) return false;
    return reqStartMs < bEndWithBuffer && reqEndMs > bStart;
  });
}
