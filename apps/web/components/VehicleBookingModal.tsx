'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { getLocalTodayIso } from '@ruedalo/types';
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
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { uploadPaymentReceipt } from '@/lib/storage-client';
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
  const [dbMethods, setDbMethods] = useState<
    { id: string; name: string; fields_json: { label: string; value: string }[] }[]
  >([]);
  const [selectedMethodName, setSelectedMethodName] = useState<string>('Zelle');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(
    () => getLocalTodayIso()
  );
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoIdx, setPhotoIdx] = useState(0);

  const gallery = useMemo(() => {
    return vehicle.images && vehicle.images.length > 0 ? vehicle.images : [vehicle.imageUrl];
  }, [vehicle.images, vehicle.imageUrl]);

  useEffect(() => {
    setPhotoIdx(0);
  }, [vehicle.id]);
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
    setDriverName((prev) => prev || user.fullName);
    setDriverEmail((prev) => prev || user.email);
    setDriverPhone((prev) => prev || user.phone);
    let active = true;
    const supabase = createBrowserSupabaseClient();
    void supabase
      .rpc('sync_expired_kyc_for_client', { p_client_id: user.id })
      .then(() =>
        Promise.all([
          supabase
            .from('clients')
            .select('kyc_status, full_name, phone_whatsapp, driver_license_number')
            .eq('id', user.id)
            .maybeSingle(),
          supabase
            .from('payment_methods')
            .select('id, name, fields_json')
            .eq('is_active', true)
            .order('created_at', { ascending: true }),
        ])
      )
      .then(([profRes, methodsRes]) => {
      if (!active) return;
      const clientProfile = profRes.data;
      setKycStatus(clientProfile?.kyc_status ?? 'not_submitted');
      if (clientProfile?.full_name) setDriverName((prev) => prev || clientProfile.full_name);
      if (clientProfile?.phone_whatsapp) setDriverPhone((prev) => prev || clientProfile.phone_whatsapp);
      if (clientProfile?.driver_license_number) {
        setDriverLicense((prev) => prev || clientProfile.driver_license_number);
      }
      const methods = (methodsRes.data ?? []) as {
        id: string;
        name: string;
        fields_json: { label: string; value: string }[];
      }[];
      setDbMethods(methods);
      if (methods.length > 0) {
        setSelectedMethodName(methods[0].name);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id, user?.fullName, user?.email, user?.phone]);

  const rawDays = calculateTripDays(startDate, endDate);
  const pricing = calculateTripPricing({
    dailyRate: vehicle.dailyRate,
    days: Math.max(1, rawDays),
    protectionPlan,
    depositAmount: vehicle.depositAmount,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const validationErrors = validateBookingForm({
      driverName,
      driverEmail,
      driverPhone,
      driverLicense,
      startDate,
      endDate,
    });

    if (paymentReference.trim().length < 4) {
      validationErrors.paymentReference = 'Ingresa el número de referencia del pago.';
    }
    if (!paymentDate) {
      validationErrors.paymentDate = 'Indica la fecha en que realizaste el pago.';
    }
    if (!receiptFile) {
      validationErrors.receiptFile = 'Adjunta la imagen del comprobante de pago.';
    }
    if (!acceptedTerms) {
      validationErrors.terms = 'Debes aceptar los Términos y Condiciones.';
    }

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    if (!user?.id) return;
    if (!vehicle.hostId) {
      setSubmitError('No se pudo identificar al anfitrión del vehículo.');
      return;
    }
    if (vehicle.hostId === user.id) {
      setSubmitError('No puedes reservar tu propio vehículo.');
      return;
    }
    setIsSubmitting(true);
    const bookingCode = generateBookingCode();

    try {
      const { storagePath } = await uploadPaymentReceipt({
        userId: user.id,
        bookingCode,
        file: receiptFile!,
      });

      const supabase = createBrowserSupabaseClient();
      const { data: insertedBooking, error: bkErr } = await supabase
        .from('bookings')
        .insert({
          booking_code: bookingCode,
          vehicle_id: vehicle.id,
          guest_id: user.id,
          host_id: vehicle.hostId,
          trip_range: `[${startDate}T12:00:00Z,${endDate}T12:00:00Z)`,
          status: 'payment_under_review',
          days_count: Math.max(1, rawDays),
          daily_rate_usd: vehicle.dailyRate,
          subtotal_usd: pricing.baseSubtotal,
          extras_usd: pricing.protectionTotal,
          guest_service_fee_usd: pricing.serviceFee,
          host_commission_usd: Math.round(pricing.baseSubtotal * 0.2),
          security_deposit_usd: pricing.refundableDeposit,
          total_payable_usd: pricing.totalDueNow,
          host_net_payout_usd: Math.round(pricing.baseSubtotal * 0.8),
        })
        .select('id')
        .single();

      if (bkErr || !insertedBooking) {
        throw new Error(
          bkErr?.message?.includes('no_overlapping_active_bookings')
            ? 'Este vehículo ya no está disponible en esas fechas (incluye 2 días de seguridad tras la última reserva).'
            : bkErr?.message ?? 'No se pudo registrar la reserva.'
        );
      }

      const { error: payErr } = await supabase.from('payments').insert({
        booking_id: insertedBooking.id,
        user_id: user.id,
        method: selectedMethodName,
        mode: 'manual_assisted',
        amount_usd: pricing.totalDueNow,
        reference_code: paymentReference.trim(),
        paid_at_date: paymentDate,
        receipt_storage_path: storagePath,
        terms_accepted_at: new Date().toISOString(),
        status: 'under_review',
      });

      if (payErr) {
        throw new Error(payErr.message);
      }

      const record: BookingRecord = {
        id: insertedBooking.id,
        code: bookingCode,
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
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Error al procesar la solicitud de pago.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1E36]/45 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-modal-title"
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
              {confirmedBooking ? 'Solicitud enviada (en validación)' : vehicle.title}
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
        ) : user && kycStatus === null ? (
          <div className="p-10 text-center text-sm text-[#64748B]">
            Verificando estado de identidad...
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
                  src={gallery[photoIdx] ?? vehicle.imageUrl}
                  alt={`${vehicle.title} - foto ${photoIdx + 1}`}
                  fill
                  sizes="(max-width: 1024px) 100vw, 450px"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
                <button
                  type="button"
                  aria-label="Imagen anterior"
                  onClick={() =>
                    setPhotoIdx((prev) => (prev - 1 + gallery.length) % gallery.length)
                  }
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors shadow-md"
                >
                  <ChevronLeft className="w-5 h-5 text-white" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Siguiente imagen"
                  onClick={() => setPhotoIdx((prev) => (prev + 1) % gallery.length)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors shadow-md"
                >
                  <ChevronRight className="w-5 h-5 text-white" aria-hidden="true" />
                </button>
                {gallery.length > 1 && (
                  <span className="absolute bottom-3 right-3 px-2.5 py-0.5 rounded-full bg-black/55 text-white text-[11px] font-semibold tabular-nums">
                    {photoIdx + 1} / {gallery.length}
                  </span>
                )}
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

              {/* Payment method (Dynamic from Admin + Assisted Gateway) */}
              <div className="space-y-3">
                <span className="block text-xs font-semibold text-[#0F1E36]">
                  Método de pago bajo custodia
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(dbMethods.length > 0
                    ? dbMethods.map((m) => m.name)
                    : PAYMENT_METHODS
                  ).map((methodName) => (
                    <button
                      key={methodName}
                      type="button"
                      aria-pressed={selectedMethodName === methodName}
                      onClick={() => {
                        setSelectedMethodName(methodName);
                        if (PAYMENT_METHODS.includes(methodName as PaymentMethod)) {
                          setPaymentMethod(methodName as PaymentMethod);
                        }
                      }}
                      className={`min-h-[40px] px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        selectedMethodName === methodName
                          ? 'bg-[#0F1E36] text-white border-[#0F1E36]'
                          : 'bg-white text-[#64748B] border-[#CBD5E1] hover:text-[#0F1E36]'
                      }`}
                    >
                      {methodName}
                    </button>
                  ))}
                </div>

                {dbMethods.find((m) => m.name === selectedMethodName) && (
                  <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 space-y-1 text-xs">
                    <p className="font-semibold text-[#0F1E36]">
                      Datos para transferir ({selectedMethodName}):
                    </p>
                    {dbMethods
                      .find((m) => m.name === selectedMethodName)!
                      .fields_json.map((f, idx) => (
                        <p key={idx} className="text-[#64748B]">
                          <span className="font-semibold text-[#0F1E36]">{f.label}:</span>{' '}
                          {f.value}
                        </p>
                      ))}
                  </div>
                )}

                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <strong>Aviso importante:</strong> El pago no se valida inmediatamente.
                  El equipo administrativo cuenta con una ventana máxima de{' '}
                  <strong>6 horas hábiles</strong> para su validación.
                </div>
              </div>

              {/* Payment discharge fields */}
              <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                <h3 className="text-xs font-semibold text-[#0F1E36]">
                  Descargo de pago y comprobante
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pay-reference"
                      className="block text-xs text-[#64748B]"
                    >
                      Número de referencia
                    </label>
                    <input
                      id="pay-reference"
                      type="text"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="Ej. 00482918"
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                    {errors.paymentReference && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.paymentReference}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="pay-date"
                      className="block text-xs text-[#64748B]"
                    >
                      Fecha del pago
                    </label>
                    <input
                      id="pay-date"
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                    {errors.paymentDate && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.paymentDate}
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="pay-receipt"
                    className="block text-xs text-[#64748B]"
                  >
                    Comprobante de pago (imagen)
                  </label>
                  <input
                    id="pay-receipt"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                    className="mt-1 block w-full text-xs text-[#0F1E36]"
                  />
                  {errors.receiptFile && (
                    <p role="alert" className="mt-1 text-xs text-red-700">
                      {errors.receiptFile}
                    </p>
                  )}
                </div>
                <label className="flex items-start gap-2 text-xs text-[#0F1E36] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  <span>
                    Acepto los <strong>Términos y Condiciones</strong> de alquiler y
                    entiendo que la reserva se confirmará tras la validación del pago.
                  </span>
                </label>
                {errors.terms && (
                  <p role="alert" className="text-xs text-red-700">
                    {errors.terms}
                  </p>
                )}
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

              {submitError && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {submitError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] disabled:opacity-60 text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
              >
                {isSubmitting ? 'Subiendo comprobante y enviando...' : 'Reportar pago y solicitar reserva'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
