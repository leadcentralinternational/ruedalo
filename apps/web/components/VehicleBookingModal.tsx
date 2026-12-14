'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  X,
  Star,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  Check,
  Users,
  Fuel,
  Gauge,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { useAuthStore } from '@/lib/use-auth-store';
import {
  PROTECTION_PLANS,
  calculateTripDays,
  calculateTripPricing,
  generateBookingCode,
  validateBookingForm,
  type BookingRecord,
  type PaymentMethod,
  type ProtectionPlanId,
  type Vehicle,
} from '@/lib/rental-logic';

const PAYMENT_METHODS: PaymentMethod[] = [
  'Tarjeta',
  'Zelle',
  'Binance Pay',
  'Pago Móvil',
];

interface VehicleBookingModalProps {
  vehicle: Vehicle;
  initialStartDate: string;
  initialEndDate: string;
  onClose: () => void;
  onConfirmBooking: (booking: BookingRecord) => void;
}

export default function VehicleBookingModal({
  vehicle,
  initialStartDate,
  initialEndDate,
  onClose,
  onConfirmBooking,
}: VehicleBookingModalProps) {
  const { user } = useAuthStore();
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [protectionPlan, setProtectionPlan] =
    useState<ProtectionPlanId>('basica');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Zelle');
  const [driverName, setDriverName] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverLicense, setDriverLicense] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmedBooking, setConfirmedBooking] =
    useState<BookingRecord | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!user?.id) {
      setKycStatus(null);
      return;
    }
    let active = true;
    const supabase = createBrowserSupabaseClient();
    supabase
      .from('profiles')
      .select('kyc_status')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setKycStatus(data?.kyc_status ?? 'not_submitted');
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const rawDays = calculateTripDays(startDate, endDate);
  const pricing = calculateTripPricing({
    dailyRate: vehicle.dailyRate,
    days: Math.max(1, rawDays),
    protectionPlan,
    depositAmount: vehicle.depositAmount,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validateBookingForm({
      driverName,
      driverEmail,
      driverPhone,
      driverLicense,
      startDate,
      endDate,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const record: BookingRecord = {
      id: `bk-${Date.now()}`,
      code: generateBookingCode(),
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      vehicleImage: vehicle.imageUrl,
      city: vehicle.city,
      hostName: vehicle.hostName,
      pickupZone: vehicle.pickupZone,
      startDate,
      endDate,
      days: rawDays,
      protectionPlan,
      paymentMethod,
      driverName: driverName.trim(),
      driverEmail: driverEmail.trim(),
      driverPhone: driverPhone.trim(),
      driverLicense: driverLicense.trim(),
      tripTotal: pricing.tripTotal,
      refundableDeposit: pricing.refundableDeposit,
      totalDueNow: pricing.totalDueNow,
      status: 'Confirmada',
      createdAt: new Date().toISOString(),
    };

    onConfirmBooking(record);
    setConfirmedBooking(record);
    setErrors({});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1E36]/45 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-modal-title"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white border border-[#E2E8F0] rounded-2xl shadow-[0_24px_60px_-20px_rgba(15,30,54,0.35)]"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-[#E2E8F0] px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#64748B]">
              {vehicle.category} · {vehicle.year} · {vehicle.city}
            </p>
            <h2
              id="booking-modal-title"
              className="font-display text-lg sm:text-xl font-bold text-[#0F1E36] truncate"
            >
              {confirmedBooking ? 'Reserva confirmada' : vehicle.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de reserva"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#0F1E36] hover:bg-[#F8FAFC] transition-colors shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {confirmedBooking ? (
          <div className="p-6 sm:p-8 max-w-2xl mx-auto">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-full bg-[#00B4D8]/15 text-[#0F1E36] flex items-center justify-center shrink-0">
                <CheckCircle2
                  className="w-6 h-6 text-[#0086A8]"
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#2B4C7E] tabular-nums">
                  Código {confirmedBooking.code}
                </p>
                <h3 className="mt-1 font-display text-2xl font-bold text-[#0F1E36]">
                  Tu viaje en {confirmedBooking.vehicleTitle} está reservado
                </h3>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
                  Hemos registrado tu solicitud bajo custodia de RUEDALO.
                  Enviamos el comprobante a{' '}
                  <span className="font-medium text-[#0F1E36]">
                    {confirmedBooking.driverEmail}
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="mt-6 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-3 text-sm tabular-nums">
              <div className="flex justify-between gap-4">
                <span className="text-[#64748B]">Fechas del viaje</span>
                <span className="font-medium text-[#0F1E36]">
                  {confirmedBooking.startDate} al {confirmedBooking.endDate} (
                  {confirmedBooking.days}{' '}
                  {confirmedBooking.days === 1 ? 'día' : 'días'})
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#64748B]">Punto de entrega</span>
                <span className="font-medium text-[#0F1E36] text-right">
                  {confirmedBooking.pickupZone}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#64748B]">Anfitrión verificado</span>
                <span className="font-medium text-[#0F1E36]">
                  {confirmedBooking.hostName}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#64748B]">Método de pago</span>
                <span className="font-medium text-[#0F1E36]">
                  {confirmedBooking.paymentMethod}
                </span>
              </div>
              <div className="pt-3 border-t border-[#E2E8F0] flex justify-between gap-4">
                <span className="text-[#64748B]">
                  Total en custodia (incluye ${confirmedBooking.refundableDeposit}{' '}
                  de depósito reembolsable)
                </span>
                <span className="font-display text-base font-bold text-[#0F1E36]">
                  ${confirmedBooking.totalDueNow}
                </span>
              </div>
            </div>

            <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-5 py-2.5 rounded-lg border border-[#CBD5E1] text-sm font-medium text-[#0F1E36] hover:bg-[#F8FAFC] transition-colors"
              >
                Seguir explorando
              </button>
              <Link
                href="/mis-viajes"
                onClick={onClose}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0F1E36] text-white text-sm font-semibold hover:bg-[#2B4C7E] transition-colors inline-flex items-center justify-center"
              >
                Ver en Mis viajes
              </Link>
            </div>
          </div>
        ) : !user || kycStatus !== 'approved' ? (
          <div className="p-6 sm:p-10 max-w-lg mx-auto text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center mx-auto text-[#2B4C7E]">
              <ShieldCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="font-display text-xl font-bold text-[#0F1E36]">
              {!user
                ? 'Inicia sesión para alquilar este vehículo'
                : 'Validación de identidad requerida (KYC)'}
            </h3>
            <p className="text-sm text-[#64748B] leading-relaxed">
              {!user
                ? 'Para solicitar un alquiler en RUEDALO debes iniciar sesión (con Google o tu correo) y completar tu verificación de identidad.'
                : 'Tu cuenta aún no tiene la validación de identidad aprobada. Sube tus documentos en Mi Perfil o espera la aprobación del administrador para poder reservar.'}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row justify-center gap-3">
              {!user ? (
                <>
                  <Link
                    href="/ingresar"
                    onClick={onClose}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center"
                  >
                    Iniciar sesión
                  </Link>
                  <Link
                    href="/registro"
                    onClick={onClose}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#CBD5E1] text-[#0F1E36] text-sm font-medium hover:bg-[#F8FAFC] inline-flex items-center justify-center"
                  >
                    Crear cuenta
                  </Link>
                </>
              ) : (
                <Link
                  href="/perfil"
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center"
                >
                  Ir a Mi perfil / Validación
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left column: Vehicle overview & host details */}
            <div className="lg:col-span-6 space-y-6 lg:sticky lg:top-20 lg:self-start">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                <Image
                  src={vehicle.imageUrl}
                  alt={vehicle.title}
                  fill
                  sizes="(max-width: 1024px) 100vw, 450px"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F1E36] tabular-nums">
                    <Star
                      className="w-4 h-4 fill-[#00B4D8] text-[#00B4D8]"
                      aria-hidden="true"
                    />
                    {vehicle.rating.toFixed(2)} · {vehicle.tripsCount} viajes
                  </span>
                  <span className="text-xs text-[#64748B]">
                    {vehicle.mileagePolicy}
                  </span>
                </div>

                <p className="mt-3 text-sm text-[#64748B] leading-relaxed">
                  {vehicle.description}
                </p>

                <div className="mt-4 grid grid-cols-3 gap-3 py-4 border-y border-[#E2E8F0] text-xs text-[#0F1E36]">
                  <div className="flex items-center gap-2">
                    <Users
                      className="w-4 h-4 text-[#2B4C7E] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{vehicle.seats} plazas</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Gauge
                      className="w-4 h-4 text-[#2B4C7E] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{vehicle.transmission}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Fuel
                      className="w-4 h-4 text-[#2B4C7E] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{vehicle.fuel}</span>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[#0F1E36]">
                  Incluido en este vehículo
                </h3>
                <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#64748B]">
                  {vehicle.features.map((feature) => (
                    <li key={feature} className="flex items-center gap-2">
                      <Check
                        className="w-3.5 h-3.5 text-[#2B4C7E] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-[#E2E8F0] space-y-2 text-xs text-[#64748B]">
                <div className="flex items-center gap-2 text-[#0F1E36] font-medium">
                  <MapPin
                    className="w-4 h-4 text-[#2B4C7E] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{vehicle.pickupZone}</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="w-4 h-4 text-[#2B4C7E] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Anfitrión: {vehicle.hostName} · {vehicle.hostTrips} viajes ·
                    Responde en ~{vehicle.hostResponseMinutes} min
                  </span>
                </div>
              </div>
            </div>

            {/* Right column: Contiguous booking & checkout module */}
            <form
              onSubmit={handleSubmit}
              noValidate
              className="lg:col-span-6 space-y-5"
            >
              {/* Dates */}
              <div>
                <h3 className="font-display text-base font-semibold text-[#0F1E36]">
                  Fechas y cobertura
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="modal-start-date"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Retiro
                    </label>
                    <input
                      id="modal-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="modal-end-date"
                      className="block text-xs font-medium text-[#64748B]"
                    >
                      Devolución
                    </label>
                    <input
                      id="modal-end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                </div>
                {errors.dates && (
                  <p role="alert" className="mt-1.5 text-xs text-red-700">
                    {errors.dates}
                  </p>
                )}
              </div>

              {/* Protection Plan */}
              <fieldset>
                <legend className="text-xs font-semibold text-[#0F1E36]">
                  Plan de protección
                </legend>
                <div className="mt-2 space-y-2">
                  {(
                    Object.keys(PROTECTION_PLANS) as ProtectionPlanId[]
                  ).map((planKey) => {
                    const plan = PROTECTION_PLANS[planKey];
                    const selected = protectionPlan === plan.id;
                    return (
                      <label
                        key={plan.id}
                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                          selected
                            ? 'border-[#0F1E36] bg-[#F8FAFC]'
                            : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="protectionPlan"
                          value={plan.id}
                          checked={selected}
                          onChange={() => setProtectionPlan(plan.id)}
                          className="mt-0.5 accent-[#0F1E36]"
                        />
                        <div className="min-w-0">
                          <span className="block text-sm font-semibold text-[#0F1E36]">
                            {plan.label}
                          </span>
                          <span className="block text-xs text-[#64748B]">
                            {plan.summary}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Payment method */}
              <div>
                <span className="block text-xs font-semibold text-[#0F1E36]">
                  Método de pago bajo custodia
                </span>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PAYMENT_METHODS.map((method) => (
                    <button
                      key={method}
                      type="button"
                      aria-pressed={paymentMethod === method}
                      onClick={() => setPaymentMethod(method)}
                      className={`min-h-[40px] px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        paymentMethod === method
                          ? 'bg-[#0F1E36] text-white border-[#0F1E36]'
                          : 'bg-white text-[#64748B] border-[#CBD5E1] hover:text-[#0F1E36]'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              {/* Driver verification details */}
              <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                <h3 className="text-xs font-semibold text-[#0F1E36]">
                  Datos del conductor para verificación
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="driver-name"
                      className="block text-xs text-[#64748B]"
                    >
                      Nombre y apellido
                    </label>
                    <input
                      id="driver-name"
                      type="text"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="Ej. Luis Pérez"
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                    {errors.driverName && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.driverName}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="driver-email"
                      className="block text-xs text-[#64748B]"
                    >
                      Correo electrónico
                    </label>
                    <input
                      id="driver-email"
                      type="email"
                      value={driverEmail}
                      onChange={(e) => setDriverEmail(e.target.value)}
                      placeholder="luis@correo.com"
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                    {errors.driverEmail && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.driverEmail}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="driver-phone"
                      className="block text-xs text-[#64748B]"
                    >
                      Teléfono / WhatsApp
                    </label>
                    <input
                      id="driver-phone"
                      type="tel"
                      value={driverPhone}
                      onChange={(e) => setDriverPhone(e.target.value)}
                      placeholder="+58 412 555 1234"
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                    {errors.driverPhone && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.driverPhone}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="driver-license"
                      className="block text-xs text-[#64748B]"
                    >
                      Licencia de conducir / Cédula
                    </label>
                    <input
                      id="driver-license"
                      type="text"
                      value={driverLicense}
                      onChange={(e) => setDriverLicense(e.target.value)}
                      placeholder="V-19482711"
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                    {errors.driverLicense && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.driverLicense}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Pricing breakdown */}
              <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2 text-xs sm:text-sm tabular-nums">
                <div className="flex justify-between text-[#64748B]">
                  <span>
                    ${vehicle.dailyRate} × {pricing.days}{' '}
                    {pricing.days === 1 ? 'día' : 'días'}
                  </span>
                  <span className="text-[#0F1E36]">${pricing.baseSubtotal}</span>
                </div>
                {pricing.protectionTotal > 0 && (
                  <div className="flex justify-between text-[#64748B]">
                    <span>
                      Protección {PROTECTION_PLANS[protectionPlan].label}
                    </span>
                    <span className="text-[#0F1E36]">
                      ${pricing.protectionTotal}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#64748B]">
                  <span>Gestión y verificación RUEDALO</span>
                  <span className="text-[#0F1E36]">${pricing.serviceFee}</span>
                </div>
                <div className="flex justify-between text-[#64748B]">
                  <span>Depósito reembolsable (48 h)</span>
                  <span className="text-[#0F1E36]">
                    ${pricing.refundableDeposit}
                  </span>
                </div>
                <div className="pt-2.5 border-t border-[#E2E8F0] flex justify-between items-baseline">
                  <span className="font-semibold text-[#0F1E36]">
                    Total a pagar ahora
                  </span>
                  <span
                    data-testid="booking-total-due"
                    className="font-display text-lg font-bold text-[#0F1E36]"
                  >
                    ${pricing.totalDueNow}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
              >
                Confirmar reserva
              </button>
            </form>
          </div>
        )}
      </motion.div>
    </div>
  );
}
