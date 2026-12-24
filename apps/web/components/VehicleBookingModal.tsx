'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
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
  ZoomIn,
  Copy,
  Upload,
  CreditCard,
  Trash2,
  QrCode,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { uploadPaymentReceipt } from '@/lib/storage-client';
import { useAuthStore } from '@/lib/use-auth-store';
import {
  isBinanceMethodName,
  resolveBinanceQrDisplay,
  type BinancePaymentConfig,
} from '@/lib/binance-pay';
import { isStripeMethodName } from '@/lib/stripe-checkout';
import BinanceQrCard from '@/components/BinanceQrCard';
import StripeEmbeddedCheckoutPanel from '@/components/StripeEmbeddedCheckoutPanel';
import ImageLightbox, { type LightboxImageItem } from '@/components/ImageLightbox';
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
  'Stripe',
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
  const [identityStatus, setIdentityStatus] = useState<string | null>(null);
  const [drivingStatus, setDrivingStatus] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [protectionPlan, setProtectionPlan] =
    useState<ProtectionPlanId>('basica');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Zelle');
  const [dbMethods, setDbMethods] = useState<
    {
      id: string;
      name: string;
      fields_json: { label: string; value: string }[];
      config_json?: BinancePaymentConfig | null;
    }[]
  >([]);
  const [enabledPaymentNames, setEnabledPaymentNames] = useState<string[]>(PAYMENT_METHODS);
  const [selectedMethodName, setSelectedMethodName] = useState<string>('Zelle');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(
    () => getLocalTodayIso()
  );
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [photoLoadedMap, setPhotoLoadedMap] = useState<Record<string, boolean>>({});
  const [lightboxItems, setLightboxItems] = useState<LightboxImageItem[] | null>(null);
  const [lightboxInitialIdx, setLightboxInitialIdx] = useState(0);
  const [showPaymentDetailsModal, setShowPaymentDetailsModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [binanceOrder, setBinanceOrder] = useState<{
    bookingId: string;
    bookingCode: string;
    totalDueUsd: number;
    currency: string;
    daysCount: number;
    tripTotalUsd: number;
    refundableDepositUsd: number;
    autoVerifyAvailable: boolean;
  } | null>(null);
  const [binanceOrderIdInput, setBinanceOrderIdInput] = useState('');
  const [binanceInitLoading, setBinanceInitLoading] = useState(false);
  const [binanceVerifying, setBinanceVerifying] = useState(false);
  const [binanceStatusMsg, setBinanceStatusMsg] = useState<string | null>(null);
  const [binanceErrorMsg, setBinanceErrorMsg] = useState<string | null>(null);
  const dischargeSectionRef = useRef<HTMLDivElement | null>(null);

  const gallery = useMemo(() => {
    if (vehicle.images && vehicle.images.length > 0) return vehicle.images;
    return vehicle.imageUrl ? [vehicle.imageUrl] : [];
  }, [vehicle.images, vehicle.imageUrl]);

  useEffect(() => {
    setPhotoIdx(0);
  }, [vehicle.id]);

  // Preload all gallery photos in background so slide transitions and zoom are instant
  useEffect(() => {
    if (typeof window === 'undefined' || gallery.length === 0) return;
    gallery.forEach((src) => {
      const img = new window.Image();
      img.decoding = 'async';
      img.onload = () => {
        setPhotoLoadedMap((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
      };
      img.src = src;
    });
  }, [gallery]);

  // Manage local object URL for payment receipt preview
  useEffect(() => {
    if (!receiptFile) {
      setReceiptPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(receiptFile);
    setReceiptPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [receiptFile]);

  const [driverName, setDriverName] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverLicense, setDriverLicense] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmedBooking, setConfirmedBooking] =
    useState<BookingRecord | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxItems) return; // ImageLightbox handles its own Escape
      if (showPaymentDetailsModal) {
        setShowPaymentDetailsModal(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, lightboxItems, showPaymentDetailsModal]);

  const copyToClipboard = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      // Fallback for non-HTTPS or restricted clipboard
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((curr) => (curr === key ? null : curr));
        }, 2000);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const selectedDbMethod = useMemo(
    () =>
      dbMethods.find(
        (m) => m.name.trim().toLowerCase() === selectedMethodName.trim().toLowerCase()
      ) ?? null,
    [dbMethods, selectedMethodName]
  );

  const openGalleryLightbox = (startIndex: number) => {
    if (gallery.length === 0) return;
    setLightboxInitialIdx(startIndex);
    setLightboxItems(
      gallery.map((src, i) => ({
        src,
        alt: `${vehicle.title} - foto ${i + 1}`,
        caption: `${vehicle.title} · Foto ${i + 1} de ${gallery.length}`,
      }))
    );
  };

  useEffect(() => {
    if (!user?.id) {
      setIdentityStatus(null);
      setDrivingStatus(null);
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
            .select(
              'identity_status, driving_status, kyc_status, full_name, phone_whatsapp, driver_license_number'
            )
            .eq('id', user.id)
            .maybeSingle(),
          supabase
            .from('payment_methods')
            .select('id, name, fields_json, config_json')
            .eq('is_active', true)
            .order('created_at', { ascending: true }),
          supabase
            .from('system_settings')
            .select('value_json')
            .eq('key', 'platform_settings')
            .maybeSingle(),
        ])
      )
      .then(([profRes, methodsRes, settingsRes]) => {
      if (!active) return;
      const clientProfile = profRes.data;
      setIdentityStatus(clientProfile?.identity_status ?? 'not_submitted');
      setDrivingStatus(clientProfile?.driving_status ?? 'not_submitted');
      if (clientProfile?.full_name) setDriverName((prev) => prev || clientProfile.full_name);
      if (clientProfile?.phone_whatsapp) setDriverPhone((prev) => prev || clientProfile.phone_whatsapp);
      if (clientProfile?.driver_license_number) {
        setDriverLicense((prev) => prev || clientProfile.driver_license_number);
      }
      const methods = (methodsRes.data ?? []) as {
        id: string;
        name: string;
        fields_json: { label: string; value: string }[];
        config_json?: BinancePaymentConfig | null;
      }[];
      setDbMethods(methods);

      const settingsObj = settingsRes.data?.value_json as
        | { enabledPayments?: string[] }
        | null
        | undefined;
      const configuredList =
        Array.isArray(settingsObj?.enabledPayments) && settingsObj.enabledPayments.length > 0
          ? settingsObj.enabledPayments
          : PAYMENT_METHODS;
      setEnabledPaymentNames(configuredList);
      setSelectedMethodName((prev) =>
        configuredList.includes(prev) ? prev : configuredList[0] ?? 'Zelle'
      );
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

  const handleInitBinanceAutoOrder = async () => {
    setBinanceErrorMsg(null);
    setBinanceStatusMsg(null);
    setBinanceInitLoading(true);
    try {
      const res = await fetch('/api/payments/binance/init-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicleId: vehicle.id,
          startDate,
          endDate,
          protectionPlan,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        bookingId?: string;
        bookingCode?: string;
        totalDueUsd?: number;
        currency?: string;
        daysCount?: number;
        tripTotalUsd?: number;
        refundableDepositUsd?: number;
        autoVerifyAvailable?: boolean;
      };
      if (!res.ok || !data.ok || !data.bookingId || !data.bookingCode) {
        setBinanceErrorMsg(data.error ?? 'No se pudo iniciar la orden de pago con Binance.');
        return;
      }
      setAcceptedTerms(true);
      setBinanceOrder({
        bookingId: data.bookingId,
        bookingCode: data.bookingCode,
        totalDueUsd: Number(data.totalDueUsd ?? pricing.totalDueNow),
        currency: data.currency ?? 'USDT',
        daysCount: Number(data.daysCount ?? Math.max(1, rawDays)),
        tripTotalUsd: Number(data.tripTotalUsd ?? pricing.tripTotal),
        refundableDepositUsd: Number(data.refundableDepositUsd ?? pricing.refundableDeposit),
        autoVerifyAvailable: Boolean(data.autoVerifyAvailable),
      });
      setBinanceStatusMsg(
        data.autoVerifyAvailable
          ? 'Orden creada. Escanea el QR, envía el monto exacto en USDT y verificaremos el pago automáticamente.'
          : 'Orden creada. Realiza el pago y carga el comprobante manual si aún no está activa la verificación automática.'
      );
    } catch {
      setBinanceErrorMsg('Error de red al iniciar la orden de Binance Pay.');
    } finally {
      setBinanceInitLoading(false);
    }
  };

  const handleVerifyBinancePayment = async (silent = false) => {
    if (!binanceOrder || binanceVerifying) return;
    if (!silent) {
      setBinanceErrorMsg(null);
    }
    setBinanceVerifying(true);
    try {
      const res = await fetch('/api/payments/binance/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: binanceOrder.bookingId,
          orderId: binanceOrderIdInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        confirmed?: boolean;
        bookingCode?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        if (!silent) {
          setBinanceErrorMsg(data.error ?? 'No se pudo consultar Binance en este momento.');
        }
        return;
      }
      if (data.confirmed) {
        const record: BookingRecord = {
          id: binanceOrder.bookingId,
          code: data.bookingCode ?? binanceOrder.bookingCode,
          vehicleId: vehicle.id,
          vehicleTitle: vehicle.title,
          vehicleImage: vehicle.imageUrl,
          city: vehicle.city,
          hostName: vehicle.hostName,
          pickupZone: vehicle.pickupZone,
          startDate,
          endDate,
          days: binanceOrder.daysCount,
          protectionPlan,
          paymentMethod: 'Binance Pay',
          driverName: driverName.trim() || user?.fullName || 'Conductor',
          driverEmail: driverEmail.trim() || user?.email || '',
          driverPhone: driverPhone.trim() || user?.phone || '',
          driverLicense: driverLicense.trim(),
          tripTotal: binanceOrder.tripTotalUsd,
          refundableDeposit: binanceOrder.refundableDepositUsd,
          totalDueNow: binanceOrder.totalDueUsd,
          status: 'Confirmada',
          createdAt: new Date().toISOString(),
        };
        setShowPaymentDetailsModal(false);
        setBinanceOrder(null);
        onConfirmBooking(record);
        setConfirmedBooking(record);
        return;
      }
      if (!silent && data.message) {
        setBinanceStatusMsg(data.message);
      }
    } catch {
      if (!silent) {
        setBinanceErrorMsg('Error de red al verificar el pago en Binance.');
      }
    } finally {
      setBinanceVerifying(false);
    }
  };

  // Auto-polling cada 7s mientras el modal de pago Binance tiene orden pendiente activa
  useEffect(() => {
    if (!showPaymentDetailsModal || !binanceOrder || !binanceOrder.autoVerifyAvailable) return;
    const interval = window.setInterval(() => {
      void handleVerifyBinancePayment(true);
    }, 7000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPaymentDetailsModal, binanceOrder?.bookingId, binanceOrderIdInput]);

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
      const { data: rpcResult, error: rpcErr } = await supabase.rpc(
        'create_booking_with_payment',
        {
          p_vehicle_id: vehicle.id,
          p_start_date: startDate,
          p_end_date: endDate,
          p_protection_plan: protectionPlan,
          p_payment_method: selectedMethodName,
          p_reference_code: paymentReference.trim(),
          p_paid_at_date: paymentDate,
          p_receipt_storage_path: storagePath,
          p_booking_code: bookingCode,
        }
      );

      if (rpcErr || !rpcResult) {
        throw new Error(
          rpcErr?.message?.includes('no_overlapping_active_bookings')
            ? 'Este vehículo ya no está disponible en esas fechas (incluye 2 días de seguridad tras la última reserva).'
            : rpcErr?.message ?? 'No se pudo registrar la reserva.'
        );
      }

      const bookingRes = rpcResult as {
        booking_id: string;
        booking_code: string;
        days_count: number;
        trip_total_usd: number;
        security_deposit_usd: number;
        total_payable_usd: number;
      };

      const record: BookingRecord = {
        id: bookingRes.booking_id,
        code: bookingRes.booking_code ?? bookingCode,
        vehicleId: vehicle.id,
        vehicleTitle: vehicle.title,
        vehicleImage: vehicle.imageUrl,
        city: vehicle.city,
        hostName: vehicle.hostName,
        pickupZone: vehicle.pickupZone,
        startDate,
        endDate,
        days: bookingRes.days_count ?? rawDays,
        protectionPlan,
        paymentMethod,
        driverName: driverName.trim(),
        driverEmail: driverEmail.trim(),
        driverPhone: driverPhone.trim(),
        driverLicense: driverLicense.trim(),
        tripTotal: Number(bookingRes.trip_total_usd ?? pricing.tripTotal),
        refundableDeposit: Number(
          bookingRes.security_deposit_usd ?? pricing.refundableDeposit
        ),
        totalDueNow: Number(bookingRes.total_payable_usd ?? pricing.totalDueNow),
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
        ) : user && (identityStatus === null || drivingStatus === null) ? (
          <div className="p-10 text-center text-sm text-[#64748B]">
            Verificando estado de identidad y conducción...
          </div>
        ) : !user || identityStatus !== 'approved' || drivingStatus !== 'approved' ? (
          <div className="p-6 sm:p-10 max-w-lg mx-auto text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center mx-auto text-[#2B4C7E]">
              <ShieldCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="font-display text-xl font-bold text-[#0F1E36]">
              {!user
                ? 'Inicia sesión para alquilar este vehículo'
                : identityStatus === 'approved'
                  ? 'Validación de Conducción requerida (Nivel 2)'
                  : 'Validación de Identidad y Conducción requerida'}
            </h3>
            <p className="text-sm text-[#64748B] leading-relaxed">
              {!user
                ? 'Para solicitar un alquiler en RUEDALO debes iniciar sesión (con Google o tu correo) y completar tu verificación de Identidad (Nivel 1) y Conducción (Nivel 2).'
                : identityStatus === 'approved'
                  ? drivingStatus === 'pending_review'
                    ? 'Ya tienes aprobado el Nivel 1 (Identidad) y tus documentos de conducción (Nivel 2) están en revisión. Apenas un administrador los apruebe podrás reservar.'
                    : 'Ya tienes aprobado el Nivel 1 (Identidad) para publicar vehículos, pero para alquilar necesitas completar la Etapa 2 (Nivel 2): Licencia de conducir (ambos lados) y Certificado médico vial.'
                  : 'Para alquilar vehículos debes aprobar tanto la Etapa 1 (Identidad: Cédula + Selfie en vivo) como la Etapa 2 (Conducción: Licencia vigente y Certificado médico vial) en Mi Perfil.'}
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
                  href={identityStatus === 'approved' ? '/perfil#nivel-2' : '/perfil#nivel-1'}
                  onClick={onClose}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center"
                >
                  {identityStatus === 'approved'
                    ? 'Completar Nivel 2 (Conducción)'
                    : 'Ir a Mi perfil / Validación'}
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left column: Vehicle overview & host details */}
            <div className="lg:col-span-6 space-y-5 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-2.5">
                <div
                  onClick={() => openGalleryLightbox(photoIdx)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openGalleryLightbox(photoIdx);
                    }
                  }}
                  aria-label="Abrir imagen en tamaño real con zoom"
                  className="group relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] cursor-zoom-in"
                >
                  {gallery[photoIdx] ? (
                    <>
                      {!photoLoadedMap[gallery[photoIdx]] && (
                        <div className="absolute inset-0 animate-pulse bg-gradient-to-r from-[#E2E8F0] via-[#F1F5F9] to-[#E2E8F0]" />
                      )}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={gallery[photoIdx]}
                        alt={`${vehicle.title} - foto ${photoIdx + 1}`}
                        decoding="async"
                        fetchPriority="high"
                        referrerPolicy="no-referrer"
                        onLoad={() =>
                          setPhotoLoadedMap((prev) => ({
                            ...prev,
                            [gallery[photoIdx]]: true,
                          }))
                        }
                        className={`w-full h-full object-cover transition-opacity duration-200 ${
                          photoLoadedMap[gallery[photoIdx]] ? 'opacity-100' : 'opacity-0'
                        }`}
                      />
                      <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/60 group-hover:bg-black/80 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm">
                        <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ampliar / Zoom</span>
                      </span>
                    </>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-[#94A3B8]">
                      Sin fotos registradas
                    </div>
                  )}
                  {gallery.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Imagen anterior"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPhotoIdx((prev) => (prev - 1 + gallery.length) % gallery.length);
                        }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center transition-colors shadow-md"
                      >
                        <ChevronLeft className="w-5 h-5 text-white" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Siguiente imagen"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPhotoIdx((prev) => (prev + 1) % gallery.length);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 text-white flex items-center justify-center transition-colors shadow-md"
                      >
                        <ChevronRight className="w-5 h-5 text-white" aria-hidden="true" />
                      </button>
                      <span className="absolute bottom-3 right-3 px-2.5 py-0.5 rounded-full bg-black/60 text-white text-[11px] font-semibold tabular-nums">
                        {photoIdx + 1} / {gallery.length}
                      </span>
                    </>
                  )}
                </div>

                {gallery.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {gallery.map((src, i) => (
                      <button
                        key={`${src}-${i}`}
                        type="button"
                        onClick={() => setPhotoIdx(i)}
                        aria-label={`Ver foto ${i + 1}`}
                        className={`relative w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 bg-[#F1F5F9] transition-all ${
                          i === photoIdx
                            ? 'border-[#00B4D8] ring-1 ring-[#00B4D8]/40'
                            : 'border-[#E2E8F0] opacity-70 hover:opacity-100'
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={`Miniatura ${i + 1}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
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

              {/* Payment method (Dynamic from Admin + Modal with copyable details) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-semibold text-[#0F1E36]">
                    Método de pago bajo custodia
                  </span>
                  <span className="text-[11px] text-[#64748B]">
                    Haz clic para ver y copiar datos
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {enabledPaymentNames.map((methodName) => (
                    <button
                      key={methodName}
                      type="button"
                      aria-pressed={selectedMethodName === methodName}
                      onClick={() => {
                        setSelectedMethodName(methodName);
                        if (PAYMENT_METHODS.includes(methodName as PaymentMethod)) {
                          setPaymentMethod(methodName as PaymentMethod);
                        }
                        if (isStripeMethodName(methodName)) {
                          setShowPaymentDetailsModal(false);
                        } else {
                          setShowPaymentDetailsModal(true);
                        }
                      }}
                      className={`min-h-[42px] px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                        selectedMethodName === methodName
                          ? 'bg-[#0F1E36] text-white border-[#0F1E36] shadow-sm'
                          : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#0F1E36] hover:text-[#0F1E36]'
                      }`}
                    >
                      {methodName}
                    </button>
                  ))}
                </div>

                {isStripeMethodName(selectedMethodName) ? (
                  <div className="space-y-3">
                    <label className="flex items-start gap-2 text-xs text-[#0F1E36] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => {
                          setAcceptedTerms(e.target.checked);
                          if (e.target.checked) {
                            setErrors((prev) => {
                              if (!prev.terms) return prev;
                              const next = { ...prev };
                              delete next.terms;
                              return next;
                            });
                          }
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1]"
                      />
                      <span>
                        Acepto los <strong>Términos y Condiciones</strong> de alquiler para
                        proceder al pago seguro con Stripe.
                      </span>
                    </label>
                    {errors.terms && (
                      <p role="alert" className="text-xs text-red-700">
                        {errors.terms}
                      </p>
                    )}
                    <StripeEmbeddedCheckoutPanel
                      vehicleId={vehicle.id}
                      startDate={startDate}
                      endDate={endDate}
                      protectionPlan={protectionPlan}
                      totalDueUsd={pricing.totalDueNow}
                      termsAccepted={acceptedTerms}
                      onRequireTerms={() =>
                        setErrors((prev) => ({
                          ...prev,
                          terms: 'Debes aceptar los Términos y Condiciones antes de pagar con Stripe.',
                        }))
                      }
                    />
                  </div>
                ) : (
                  <>
                <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold text-[#0F1E36] flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-[#0086A8] shrink-0" aria-hidden="true" />
                      <span>Seleccionado: {selectedMethodName}</span>
                    </p>
                    <p className="text-[#64748B] mt-0.5 tabular-nums">
                      Monto a transferir:{' '}
                      <strong className="text-[#0F1E36]">${pricing.totalDueNow} USD</strong>
                      {selectedDbMethod?.fields_json?.length
                        ? ` · ${selectedDbMethod.fields_json.length} dato(s) disponibles`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPaymentDetailsModal(true)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-[#0F1E36] text-[#0F1E36] hover:bg-[#0F1E36] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    {isBinanceMethodName(selectedMethodName) ? (
                      <>
                        <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ver QR y datos de pago</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ver y copiar datos de pago</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <strong>Aviso importante:</strong> El pago no se valida inmediatamente.
                  El equipo administrativo cuenta con una ventana máxima de{' '}
                  <strong>6 horas hábiles</strong> para su validación.
                </div>
                  </>
                )}
              </div>

              {/* Payment discharge fields (solo para métodos manuales; Stripe concilia automáticamente) */}
              {!isStripeMethodName(selectedMethodName) && (
              <div
                ref={dischargeSectionRef}
                id="payment-discharge-section"
                className="space-y-3 pt-2 border-t border-[#E2E8F0]"
              >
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
                  <span className="block text-xs font-medium text-[#0F1E36] mb-1.5">
                    Comprobante de pago (imagen obligatoria)
                  </span>
                  <input
                    id="pay-receipt"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const selected = e.target.files?.[0] ?? null;
                      setReceiptFile(selected);
                      if (selected) {
                        setErrors((prev) => {
                          if (!prev.receiptFile) return prev;
                          const next = { ...prev };
                          delete next.receiptFile;
                          return next;
                        });
                      }
                    }}
                    className="sr-only"
                  />

                  {!receiptFile ? (
                    <label
                      htmlFor="pay-receipt"
                      className={`flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-3.5 w-full rounded-xl border-2 border-dashed px-4 py-4 cursor-pointer transition-colors ${
                        errors.receiptFile
                          ? 'border-red-400 bg-red-50/70 hover:bg-red-50'
                          : 'border-[#00B4D8] bg-[#F0FDFA] hover:bg-[#E0F9FA]'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-xl bg-[#00B4D8] text-[#0F1E36] flex items-center justify-center shrink-0 shadow-sm">
                        <Upload className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="text-center sm:text-left">
                        <p className="text-sm font-semibold text-[#0F1E36]">
                          Adjuntar imagen del comprobante de pago
                        </p>
                        <p className="text-xs text-[#475569] mt-0.5">
                          Haz clic aquí para cargar captura o foto (JPG, PNG o WebP)
                        </p>
                      </div>
                    </label>
                  ) : (
                    <div className="rounded-xl border border-[#00B4D8]/60 bg-[#F0FDFA] p-3 flex items-center gap-3">
                      {receiptPreviewUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setLightboxInitialIdx(0);
                            setLightboxItems([
                              {
                                src: receiptPreviewUrl,
                                alt: receiptFile.name,
                                caption: `Comprobante: ${receiptFile.name}`,
                              },
                            ]);
                          }}
                          className="relative w-16 h-16 rounded-lg overflow-hidden border border-[#CBD5E1] bg-white shrink-0 group cursor-zoom-in"
                          title="Ampliar comprobante"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={receiptPreviewUrl}
                            alt="Vista previa del comprobante"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                            <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" aria-hidden="true" />
                          </span>
                        </button>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#0F1E36] truncate">
                          {receiptFile.name}
                        </p>
                        <p className="text-[11px] text-[#0086A8] mt-0.5 tabular-nums">
                          Comprobante adjunto · {(receiptFile.size / 1024).toFixed(0)} KB
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <label
                            htmlFor="pay-receipt"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#CBD5E1] hover:border-[#0F1E36] text-[11px] font-semibold text-[#0F1E36] cursor-pointer transition-colors"
                          >
                            <Upload className="w-3 h-3" aria-hidden="true" />
                            <span>Cambiar imagen</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setReceiptFile(null)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-red-200 hover:bg-red-50 text-[11px] font-semibold text-red-700 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Quitar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {errors.receiptFile && (
                    <p role="alert" className="mt-1.5 text-xs text-red-700 font-medium">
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
              )}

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

              {!isStripeMethodName(selectedMethodName) && (
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] disabled:opacity-60 text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
              >
                {isSubmitting ? 'Subiendo comprobante y enviando...' : 'Reportar pago y solicitar reserva'}
              </button>
              )}
            </form>
          </div>
        )}
      </div>

      {/* Pop-up Modal: Payment Method Copyable Instructions */}
      {showPaymentDetailsModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F1E36]/60 backdrop-blur-[2px] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPaymentDetailsModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-details-modal-title"
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-[#E2E8F0] shadow-2xl"
          >
            <div className="sticky top-0 z-10 px-5 py-4 bg-[#0F1E36] text-white flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#00B4D8] font-semibold">
                  Datos para realizar tu pago
                </p>
                <h3
                  id="payment-details-modal-title"
                  className="font-display text-lg font-bold"
                >
                  {selectedMethodName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentDetailsModal(false)}
                aria-label="Cerrar datos de pago"
                className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Exact amount card */}
              <div className="rounded-xl border border-[#00B4D8]/40 bg-[#F0FDFA] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold text-[#0086A8] uppercase tracking-wide">
                    Monto exacto a transferir
                  </p>
                  <p className="font-display text-2xl font-bold text-[#0F1E36] tabular-nums">
                    ${pricing.totalDueNow}{' '}
                    {isBinanceMethodName(selectedMethodName)
                      ? selectedDbMethod?.config_json?.currency || 'USDT'
                      : 'USD'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyToClipboard('amount', String(pricing.totalDueNow))}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                    copiedKey === 'amount'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-[#CBD5E1] text-[#0F1E36] hover:border-[#0F1E36]'
                  }`}
                >
                  {copiedKey === 'amount' ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiar monto</span>
                    </>
                  )}
                </button>
              </div>

              {/* Binance QR Card + Auto-verification against Binance Pay API */}
              {isBinanceMethodName(selectedMethodName) && (
                <div className="space-y-3">
                  <BinanceQrCard
                    display={resolveBinanceQrDisplay({
                      amountUsd: binanceOrder?.totalDueUsd ?? pricing.totalDueNow,
                      fields: selectedDbMethod?.fields_json ?? [],
                      config: selectedDbMethod?.config_json,
                    })}
                    onZoomImage={(src, caption) => {
                      setLightboxInitialIdx(0);
                      setLightboxItems([{ src, alt: caption, caption }]);
                    }}
                  />

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#0F1E36]">
                        Confirmación automática con Binance
                      </p>
                      {binanceOrder && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-mono font-semibold">
                          {binanceOrder.bookingCode}
                        </span>
                      )}
                    </div>

                    {!binanceOrder ? (
                      <div className="space-y-2">
                        <p className="text-[11px] text-[#475569] leading-relaxed">
                          Genera tu código de reserva para que al pagar exactamente{' '}
                          <strong>
                            ${pricing.totalDueNow}{' '}
                            {selectedDbMethod?.config_json?.currency || 'USDT'}
                          </strong>{' '}
                          el sistema confirme tu pago automáticamente en segundos.
                        </p>
                        <button
                          type="button"
                          disabled={binanceInitLoading}
                          onClick={() => void handleInitBinanceAutoOrder()}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                        >
                          {binanceInitLoading
                            ? 'Generando orden de pago...'
                            : 'Activar confirmación automática de pago'}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[10px] font-semibold text-[#64748B] uppercase">
                              Nota / Concepto en Binance Pay
                            </p>
                            <p className="font-mono text-sm font-bold text-[#0F1E36]">
                              {binanceOrder.bookingCode}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void copyToClipboard('binance-code', binanceOrder.bookingCode)
                            }
                            className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 ${
                              copiedKey === 'binance-code'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F1E36]'
                            }`}
                          >
                            {copiedKey === 'binance-code' ? (
                              <>
                                <Check className="w-3 h-3" aria-hidden="true" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                <span>Copiar código</span>
                              </>
                            )}
                          </button>
                        </div>

                        <input
                          type="text"
                          value={binanceOrderIdInput}
                          onChange={(e) => setBinanceOrderIdInput(e.target.value)}
                          placeholder="ID de orden Binance (opcional para acelerar búsqueda)"
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#0F1E36]"
                        />

                        <button
                          type="button"
                          disabled={binanceVerifying}
                          onClick={() => void handleVerifyBinancePayment(false)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                        >
                          {binanceVerifying
                            ? 'Consultando Binance...'
                            : 'Ya pagué · Verificar confirmación ahora'}
                        </button>
                      </div>
                    )}

                    {binanceStatusMsg && (
                      <p className="text-[11px] text-emerald-900 leading-relaxed">
                        {binanceStatusMsg}
                      </p>
                    )}
                    {binanceErrorMsg && (
                      <p role="alert" className="text-[11px] text-red-700 font-medium">
                        {binanceErrorMsg}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Dynamic fields from Admin Finanzas -> Métodos de pago */}
              {selectedDbMethod && selectedDbMethod.fields_json.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0F1E36]">
                      Cuenta receptora RUEDALO
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const allText = [
                          `Método: ${selectedMethodName}`,
                          `Monto: $${pricing.totalDueNow} USD`,
                          ...selectedDbMethod.fields_json.map(
                            (f) => `${f.label}: ${f.value}`
                          ),
                        ].join('\n');
                        void copyToClipboard('all-fields', allText);
                      }}
                      className="text-[11px] font-semibold text-[#0086A8] hover:text-[#0F1E36] inline-flex items-center gap-1"
                    >
                      {copiedKey === 'all-fields' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                          <span className="text-emerald-700">¡Todos copiados!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>Copiar todo</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {selectedDbMethod.fields_json.map((field, idx) => {
                      const fieldKey = `field-${idx}`;
                      const isCopied = copiedKey === fieldKey;
                      return (
                        <div
                          key={fieldKey}
                          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] text-[#64748B] font-medium">
                              {field.label}
                            </p>
                            <p className="text-sm font-semibold text-[#0F1E36] break-all select-all">
                              {field.value}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void copyToClipboard(fieldKey, field.value)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors shrink-0 ${
                              isCopied
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white border border-[#CBD5E1] text-[#0F1E36] hover:border-[#0F1E36]'
                            }`}
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 leading-relaxed">
                  Aún no hay datos bancarios específicos cargados para{' '}
                  <strong>{selectedMethodName}</strong> desde el panel administrativo
                  (Finanzas → Métodos de pago). Puedes cerrar esta ventana para continuar o
                  elegir otro método activo.
                </div>
              )}

              <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-[11px] text-[#64748B] leading-relaxed">
                Una vez realizada la transferencia, cierra esta ventana para ingresar tu{' '}
                <strong className="text-[#0F1E36]">número de referencia</strong> y adjuntar la{' '}
                <strong className="text-[#0F1E36]">imagen del comprobante</strong>. La validación
                toma un máximo de 6 horas hábiles.
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPaymentDetailsModal(false)}
                  className="sm:w-auto min-h-[42px] px-4 py-2 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] transition-colors"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPaymentDetailsModal(false);
                    window.setTimeout(() => {
                      dischargeSectionRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'center',
                      });
                    }, 80);
                  }}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold transition-colors"
                >
                  Ya realicé el pago · Cargar comprobante →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-size Zoomable Image Lightbox */}
      {lightboxItems && (
        <ImageLightbox
          images={lightboxItems}
          initialIndex={lightboxInitialIdx}
          onClose={() => setLightboxItems(null)}
        />
      )}
    </div>
  );
}
