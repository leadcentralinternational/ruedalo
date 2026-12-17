'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, ShieldCheck, ArrowRight, Check, Upload, Lock, ChevronLeft, ChevronRight, X } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useNotifications } from '@/components/NotificationsProvider';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { uploadPrivateKyvDocument, uploadVehiclePhotoToR2 } from '@/lib/storage-client';
import { useAuthStore } from '@/lib/use-auth-store';
import {
  BASE_FUEL_OPTIONS,
  formatHybridFuel,
  validateHostListingForm,
  type BaseFuelType,
  type FuelType,
  type HostListingFormInput,
  type TransmissionType,
  type Vehicle,
  type VehicleCategory,
} from '@/lib/rental-logic';
import { POPULAR_CITIES } from '@/lib/catalog';

type HostCategory = Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>;

const VALID_HOST_CATEGORIES: HostCategory[] = [
  'SUV',
  'Sedán',
  '4x4',
  'Eléctricos',
  'Deportivos',
];

export default function PublishCarPageClient() {
  const searchParams = useSearchParams();
  const { user, authLoading, identity } = useAuthStore();
  const { lastEventTick } = useNotifications();

  const rawCategory = searchParams.get('categoria') as HostCategory | null;
  const initialCategory: HostCategory =
    rawCategory && VALID_HOST_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : 'SUV';

  const rawRate = Number(searchParams.get('tarifa'));
  const initialRate =
    !Number.isNaN(rawRate) && rawRate >= 20 && rawRate <= 500 ? rawRate : 85;

  const [form, setForm] = useState<HostListingFormInput>({
    brand: '',
    model: '',
    year: '2024',
    city: 'Caracas',
    category: initialCategory,
    transmission: 'Automático',
    fuel: 'Gasolina',
    dailyRate: String(initialRate),
    seats: '5',
    airportDelivery: true,
    hostName: '',
    hostPhone: '',
    description: '',
  });
  const [fuelBase, setFuelBase] = useState<BaseFuelType | 'Híbrido'>('Gasolina');
  const [hybridPrimary, setHybridPrimary] = useState<BaseFuelType>('Gasolina');
  const [hybridSecondary, setHybridSecondary] = useState<BaseFuelType>('Eléctrico');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [publishedVehicle, setPublishedVehicle] = useState<Vehicle | null>(null);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoPreviewUrls, setPhotoPreviewUrls] = useState<string[]>([]);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [plate, setPlate] = useState('');
  const [titleDocFile, setTitleDocFile] = useState<File | null>(null);
  const [rcvDocFile, setRcvDocFile] = useState<File | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [kycReason, setKycReason] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setKycStatus(null);
      return;
    }
    let active = true;
    const supabase = createBrowserSupabaseClient();
    void supabase
      .rpc('sync_expired_kyc_for_client', { p_client_id: user.id })
      .then(() =>
        supabase
          .from('clients')
          .select('kyc_status, kyc_rejection_reason, full_name, phone_whatsapp')
          .eq('id', user.id)
          .maybeSingle()
      )
      .then(({ data }) => {
        if (!active) return;
        setKycStatus(data?.kyc_status ?? 'not_submitted');
        setKycReason(data?.kyc_rejection_reason ?? null);
        const verifiedName = data?.full_name || user.fullName || '';
        const localVerifiedPhone =
          identity.phone.status === 'verificado' ? identity.phone.phone.trim() : '';
        const verifiedPhone =
          (data?.phone_whatsapp || user.phone || localVerifiedPhone || '').trim();
        // Si el teléfono ya fue verificado localmente pero aún faltaba en public.clients, sincronizarlo automáticamente
        if (!data?.phone_whatsapp && verifiedPhone.replace(/\D/g, '').length >= 7) {
          void supabase
            .from('clients')
            .update({ phone_whatsapp: verifiedPhone, updated_at: new Date().toISOString() })
            .eq('id', user.id);
        }
        setForm((prev) => ({
          ...prev,
          hostName: verifiedName || prev.hostName,
          hostPhone: verifiedPhone || prev.hostPhone,
        }));
      });
    return () => {
      active = false;
    };
  }, [user?.id, lastEventTick]);

  const parsedRate = Number(form.dailyRate) || 0;
  const hostNetDaily = Math.round(parsedRate * 0.8);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishNotice(null);
    const validationErrors = validateHostListingForm(form);
    if (form.hostPhone.replace(/\D/g, '').length < 7) {
      validationErrors.hostPhone =
        'Aún no tienes un número de teléfono validado en tu perfil. Valídalo en Mi perfil → Validación de identidad para poder publicar.';
    }
    if (fuelBase === 'Híbrido' && hybridPrimary === hybridSecondary) {
      validationErrors.fuel = 'Para vehículos híbridos debes seleccionar dos tipos de combustible distintos.';
    }
    if (plate.trim().length < 5) {
      validationErrors.plate = 'Ingresa la placa real del vehículo (mín. 5 caracteres).';
    }
    if (!titleDocFile) {
      validationErrors.titleDoc = 'Adjunta el Título de propiedad o Certificado de Registro.';
    }
    if (!rcvDocFile) {
      validationErrors.rcvDoc = 'Adjunta la póliza RCV o seguro vigente.';
    }
    if (!form.dailyRate || Number(form.dailyRate) < 10 || Number(form.dailyRate) > 1000) {
      validationErrors.dailyRate = 'Ingresa una tarifa diaria válida (entre $10 y $1000 USD por 24h).';
    }
    if (photoFiles.length < 5) {
      validationErrors.photo = 'Debes cargar al menos 5 fotos reales del vehículo.';
    }
    if (!acceptedTerms) {
      validationErrors.terms = 'Debes aceptar el contrato de Términos y Condiciones de Anfitrión.';
    }
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const normalizedPlate = plate.trim().toUpperCase();
    setIsPublishing(true);
    const rateNum = Math.round(Number(form.dailyRate));
    const yearNum = Number(form.year);
    const seatsNum = Math.max(2, Math.min(9, Number(form.seats) || 5));
    const localVehicleId = `veh-host-${Date.now()}`;

    let finalImageUrl = '';
    const uploadedPhotos: { objectKey: string; publicUrl: string }[] = [];

    try {
      const supabasePre = createBrowserSupabaseClient();
      const { data: plateExists } = await supabasePre.rpc('check_plate_exists', {
        p_plate: normalizedPlate,
      });

      if (plateExists) {
        setErrors({ plate: 'Ya existe un vehículo registrado con esta placa en el sistema.' });
        setIsPublishing(false);
        return;
      }

      for (const file of photoFiles) {
        const uploaded = await uploadVehiclePhotoToR2({
          vehicleId: localVehicleId,
          file,
        });
        uploadedPhotos.push({
          objectKey: uploaded.objectKey,
          publicUrl: uploaded.publicUrl,
        });
      }
      if (uploadedPhotos.length < 5) {
        throw new Error('Debes cargar al menos 5 fotos reales del vehículo antes de publicar.');
      }
      finalImageUrl = uploadedPhotos[0].publicUrl;

      const supabase = createBrowserSupabaseClient();
      const { data: authData } = await supabase.auth.getUser();
      if (authData.user) {
        const bodyTypeMap: Record<HostCategory, string> = {
          SUV: 'suv',
          Sedán: 'sedan',
          '4x4': '4x4',
          Eléctricos: 'suv',
          Deportivos: 'sedan',
        };
        const { data: insertedVehicle, error: vehErr } = await supabase
          .from('vehicles')
          .insert({
            host_id: authData.user.id,
            status: 'pending_review',
            make: form.brand.trim(),
            model: form.model.trim(),
            year: yearNum,
            plate: plate.trim().toUpperCase(),
            body_type: bodyTypeMap[form.category] ?? 'sedan',
            transmission: form.transmission === 'Automático' ? 'automatic' : 'manual',
            fuel_type: form.fuel,
            seats: seatsNum,
            city: form.city.trim(),
            airport_delivery_available: form.airportDelivery,
            daily_rate_usd: rateNum,
            security_deposit_usd: Math.max(120, Math.round(rateNum * 2)),
            description: form.description.trim(),
            terms_accepted_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        if (vehErr) {
          throw new Error(vehErr.message);
        }

        if (insertedVehicle) {
          const { error: photoInsErr } = await supabase.from('vehicle_photos').insert(
            uploadedPhotos.map((p, idx) => ({
              vehicle_id: insertedVehicle.id,
              object_key: p.objectKey,
              public_url: p.publicUrl,
              is_cover: idx === 0,
              sort_order: idx,
            }))
          );
          if (photoInsErr) {
            throw new Error(`No se pudieron guardar las fotos del vehículo: ${photoInsErr.message}`);
          }
          if (titleDocFile) {
            await uploadPrivateKyvDocument({
              userId: authData.user.id,
              vehicleId: insertedVehicle.id,
              docType: 'ownership_title',
              file: titleDocFile,
            });
          }
          if (rcvDocFile) {
            await uploadPrivateKyvDocument({
              userId: authData.user.id,
              vehicleId: insertedVehicle.id,
              docType: 'rcv_policy',
              file: rcvDocFile,
            });
          }
        }
      }
    } catch (err) {
      setPublishNotice(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la carga del vehículo. Intenta nuevamente.'
      );
      setIsPublishing(false);
      return;
    } finally {
      setIsPublishing(false);
    }

    const newVehicle: Vehicle = {
      id: localVehicleId,
      title: `${form.brand.trim()} ${form.model.trim()}`,
      brand: form.brand.trim(),
      model: form.model.trim(),
      year: yearNum,
      category: form.category,
      city: form.city.trim(),
      airportDelivery: form.airportDelivery,
      dailyRate: rateNum,
      depositAmount: Math.max(120, Math.round(rateNum * 2)),
      rating: 5.0,
      tripsCount: 1,
      seats: seatsNum,
      transmission: form.transmission,
      fuel: form.fuel,
      mileagePolicy: '300 km/día incluidos',
      imageUrl: photoPreviewUrls[0] ?? finalImageUrl,
      images: photoPreviewUrls.length > 0 ? photoPreviewUrls : [finalImageUrl],
      hostName: form.hostName.trim(),
      hostTrips: 1,
      hostResponseMinutes: 10,
      instantBook: true,
      pickupZone: form.airportDelivery
        ? `${form.city.trim()} · Entrega en aeropuerto disponible`
        : `${form.city.trim()} · Punto acordado al reservar`,
      description: form.description.trim(),
      features: [
        'Propietario verificado en RUEDALO',
        `${seatsNum} plazas · ${form.transmission}`,
        form.airportDelivery
          ? 'Entrega directa en aeropuerto'
          : 'Retiro coordinado en ciudad',
        'Pago protegido con depósito reembolsable',
      ],
      isUserListed: true,
    };

    setPublishedVehicle(newVehicle);
    setErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (authLoading || (user && kycStatus === null)) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
        <Navbar />
        <main className="flex-1 py-12">
          <div className="max-w-[1100px] mx-auto px-4 sm:px-6 space-y-6 animate-pulse">
            <div className="h-9 w-72 rounded bg-[#F1F5F9]" />
            <div className="h-4 w-96 max-w-full rounded bg-[#F1F5F9]" />
            <div className="h-96 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
        <Navbar />
        <main className="flex-1 py-16 sm:py-24">
          <div className="max-w-lg mx-auto px-4 sm:px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center mx-auto text-[#2B4C7E]">
              <Lock className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Inicia sesión para publicar tu vehículo
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#64748B] leading-relaxed">
              Por seguridad y cumplimiento KYC/KYV, debes ingresar con Google o tu
              correo antes de registrar un vehículo y subir sus documentos.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row justify-center gap-3">
              <Link
                href="/ingresar"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Iniciar sesión</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/registro"
                className="min-h-[46px] px-6 py-3 rounded-xl border border-[#CBD5E1] text-[#0F1E36] text-sm font-medium hover:bg-[#F8FAFC] inline-flex items-center justify-center transition-colors"
              >
                Crear cuenta con Google o correo
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (kycStatus !== null && kycStatus !== 'approved') {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
        <Navbar />
        <main className="flex-1 py-16 sm:py-24">
          <div className="max-w-lg mx-auto px-4 sm:px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center mx-auto text-[#2B4C7E]">
              <ShieldCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              {kycStatus === 'pending_review'
                ? 'Tu validación de identidad está en revisión'
                : 'Valida tu identidad antes de publicar un carro'}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#64748B] leading-relaxed">
              {kycStatus === 'pending_review'
                ? 'Ya recibimos tus documentos KYC. En cuanto un administrador apruebe tu identidad, se habilitará el registro de vehículos.'
                : kycStatus === 'rejected'
                  ? `Tu validación fue observada: ${kycReason ?? 'corrige tus documentos en Mi perfil para continuar.'}`
                  : 'Primero debes completar la validación de correo y tu expediente de identidad (KYC) en Mi perfil.'}
            </p>
            <div className="mt-7 flex justify-center">
              <Link
                href="/perfil"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Ir a Mi perfil</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          {/* Page Header */}
          <div className="max-w-3xl">
            <h1 className="font-display text-[clamp(2rem,3.4vw,2.85rem)] leading-[1.1] font-bold tracking-tight text-[#0F1E36] text-balance">
              Publica tu carro en RUEDALO
            </h1>
            <p className="mt-3 text-base text-[#64748B] leading-relaxed">
              Completa los datos de tu vehículo para activarlo en el catálogo.
              Tú defines la tarifa y disponibilidad; recibes el 80% neto de cada
              alquiler con cobros y depósito bajo custodia.
            </p>
          </div>

          {publishedVehicle ? (
            <div className="mt-10 max-w-2xl rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-7 sm:p-10">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-[#00B4D8]/15 flex items-center justify-center shrink-0">
                  <CheckCircle2
                    className="w-6 h-6 text-[#0086A8]"
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#2B4C7E]">
                    En revisión (máx. 24 horas)
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[#0F1E36]">
                    {publishedVehicle.title} {publishedVehicle.year} enviado a validación
                  </h2>
                  <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
                    Tu publicación está en estado de revisión. Nuestro equipo verificará los documentos y la tarifa propuesta de{' '}
                    <span className="font-medium text-[#0F1E36] tabular-nums">
                      ${publishedVehicle.dailyRate}/24h
                    </span>{' '}
                    en un plazo máximo de <strong>24 horas</strong> y te avisaremos mediante notificación del sistema cuando finalice el proceso.
                  </p>
                </div>
              </div>

              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <Link
                  href="/perfil?tab=carros"
                  className="min-h-[46px] px-6 py-3 rounded-xl bg-[#0F1E36] text-white text-sm font-semibold hover:bg-[#2B4C7E] transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>Ir a Validación de carros</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setPublishedVehicle(null);
                    photoPreviewUrls.forEach((u) => URL.revokeObjectURL(u));
                    setPhotoFiles([]);
                    setPhotoPreviewUrls([]);
                    setBannerIndex(0);
                    setPlate('');
                    setTitleDocFile(null);
                    setRcvDocFile(null);
                    setAcceptedTerms(false);
                    setFuelBase('Gasolina');
                    setHybridPrimary('Gasolina');
                    setHybridSecondary('Eléctrico');
                    setForm((prev) => ({
                      brand: '',
                      model: '',
                      year: '2024',
                      city: 'Caracas',
                      category: 'SUV',
                      transmission: 'Automático',
                      fuel: 'Gasolina',
                      dailyRate: '85',
                      seats: '5',
                      airportDelivery: true,
                      hostName: prev.hostName,
                      hostPhone: prev.hostPhone,
                      description: '',
                    }));
                  }}
                  className="min-h-[46px] px-5 py-3 rounded-xl border border-[#CBD5E1] bg-white text-[#0F1E36] text-sm font-medium hover:bg-[#F8FAFC] transition-colors"
                >
                  Publicar otro vehículo
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              {/* Left: Full standalone publishing form */}
              <form
                onSubmit={handleSubmit}
                noValidate
                className="lg:col-span-7 space-y-8"
              >
                {/* Step 01: Datos del vehículo */}
                <section className="space-y-4">
                  <div className="pb-3 border-b border-[#E2E8F0]">
                    <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                      01. Datos del vehículo
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Los viajeros verán el modelo exacto que publiques.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="host-brand"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Marca
                      </label>
                      <input
                        id="host-brand"
                        type="text"
                        value={form.brand}
                        onChange={(e) =>
                          setForm({ ...form, brand: e.target.value })
                        }
                        placeholder="Ej. Toyota"
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      />
                      {errors.brand && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.brand}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="host-model"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Modelo
                      </label>
                      <input
                        id="host-model"
                        type="text"
                        value={form.model}
                        onChange={(e) =>
                          setForm({ ...form, model: e.target.value })
                        }
                        placeholder="Ej. Fortuner SW4"
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      />
                      {errors.model && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.model}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="host-year"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Año
                      </label>
                      <input
                        id="host-year"
                        type="number"
                        value={form.year}
                        onChange={(e) =>
                          setForm({ ...form, year: e.target.value })
                        }
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
                      />
                      {errors.year && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.year}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="host-category"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Categoría
                      </label>
                      <select
                        id="host-category"
                        value={form.category}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            category: e.target.value as HostCategory,
                          })
                        }
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      >
                        {VALID_HOST_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="host-transmission"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Transmisión
                      </label>
                      <select
                        id="host-transmission"
                        value={form.transmission}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            transmission: e.target.value as TransmissionType,
                          })
                        }
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      >
                        <option value="Automático">Automático</option>
                        <option value="Sincrónico">Sincrónico</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="host-fuel"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Combustible
                      </label>
                      <select
                        id="host-fuel"
                        value={fuelBase}
                        onChange={(e) => {
                          const next = e.target.value as BaseFuelType | 'Híbrido';
                          setFuelBase(next);
                          if (next === 'Híbrido') {
                            const sec =
                              hybridSecondary === hybridPrimary
                                ? (BASE_FUEL_OPTIONS.find((f) => f !== hybridPrimary) ?? 'Eléctrico')
                                : hybridSecondary;
                            setHybridSecondary(sec);
                            setForm({
                              ...form,
                              fuel: formatHybridFuel(hybridPrimary, sec),
                            });
                          } else {
                            setForm({
                              ...form,
                              fuel: next as FuelType,
                            });
                          }
                        }}
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      >
                        <option value="Gasolina">Gasolina</option>
                        <option value="Gasoil">Gasoil</option>
                        <option value="Gas">Gas</option>
                        <option value="Eléctrico">Eléctrico</option>
                        <option value="Híbrido">Híbrido</option>
                      </select>
                    </div>
                  </div>

                  {fuelBase === 'Híbrido' && (
                    <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
                      <div>
                        <p className="text-xs font-semibold text-[#0F1E36]">
                          Selecciona los dos tipos de combustible del sistema híbrido
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          Se mostrará como: <strong className="text-[#0F1E36]">{form.fuel}</strong>
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="host-hybrid-primary"
                            className="block text-xs font-medium text-[#0F1E36]"
                          >
                            Combustible principal
                          </label>
                          <select
                            id="host-hybrid-primary"
                            value={hybridPrimary}
                            onChange={(e) => {
                              const nextPrimary = e.target.value as BaseFuelType;
                              const nextSecondary =
                                nextPrimary === hybridSecondary
                                  ? (BASE_FUEL_OPTIONS.find((f) => f !== nextPrimary) ?? 'Eléctrico')
                                  : hybridSecondary;
                              setHybridPrimary(nextPrimary);
                              setHybridSecondary(nextSecondary);
                              setForm({
                                ...form,
                                fuel: formatHybridFuel(nextPrimary, nextSecondary),
                              });
                            }}
                            className="mt-1.5 w-full min-h-[42px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                          >
                            {BASE_FUEL_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="host-hybrid-secondary"
                            className="block text-xs font-medium text-[#0F1E36]"
                          >
                            Combustible secundario
                          </label>
                          <select
                            id="host-hybrid-secondary"
                            value={hybridSecondary}
                            onChange={(e) => {
                              const nextSecondary = e.target.value as BaseFuelType;
                              setHybridSecondary(nextSecondary);
                              setForm({
                                ...form,
                                fuel: formatHybridFuel(hybridPrimary, nextSecondary),
                              });
                            }}
                            className="mt-1.5 w-full min-h-[42px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                          >
                            {BASE_FUEL_OPTIONS.map((opt) => (
                              <option
                                key={opt}
                                value={opt}
                                disabled={opt === hybridPrimary}
                              >
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {errors.fuel && (
                        <p role="alert" className="text-xs text-red-700">
                          {errors.fuel}
                        </p>
                      )}
                    </div>
                  )}
                </section>

                {/* Step 02: Ubicación y tarifa */}
                <section className="space-y-4">
                  <div className="pb-3 border-b border-[#E2E8F0]">
                    <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                      02. Ubicación y tarifa diaria
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Puedes ajustar tu precio y disponibilidad en cualquier
                      momento.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="host-city"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Ciudad
                      </label>
                      <input
                        id="host-city"
                        list="publish-city-options"
                        type="text"
                        value={form.city}
                        onChange={(e) =>
                          setForm({ ...form, city: e.target.value })
                        }
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      />
                      <datalist id="publish-city-options">
                        {POPULAR_CITIES.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                      {errors.city && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.city}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="host-rate"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Tarifa diaria por 24h (USD)
                      </label>
                      <input
                        id="host-rate"
                        type="number"
                        min={10}
                        max={1000}
                        value={form.dailyRate}
                        onChange={(e) =>
                          setForm({ ...form, dailyRate: e.target.value })
                        }
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
                      />
                      {errors.dailyRate ? (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.dailyRate}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                          Recibes ${hostNetDaily}/día netos (80%) · Sujeto a validación
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="host-seats"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Plazas
                      </label>
                      <input
                        id="host-seats"
                        type="number"
                        min={2}
                        max={9}
                        value={form.seats}
                        onChange={(e) =>
                          setForm({ ...form, seats: e.target.value })
                        }
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 text-sm text-[#0F1E36] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={form.airportDelivery}
                      onChange={(e) =>
                        setForm({ ...form, airportDelivery: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#0F1E36]"
                    />
                    <span>Ofrezco entrega directa en aeropuerto</span>
                  </label>
                </section>

                {/* Step 03: Propietario y descripción */}
                <section className="space-y-4">
                  <div className="pb-3 border-b border-[#E2E8F0]">
                    <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                      03. Datos del propietario y estado
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Tu teléfono y dirección nunca son públicos; se comparten
                      solo al confirmarse el pago.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="host-name"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Nombre del propietario (verificado)
                      </label>
                      <input
                        id="host-name"
                        type="text"
                        readOnly
                        value={form.hostName}
                        placeholder="Nombre verificado en tu perfil"
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg cursor-not-allowed focus:outline-none"
                      />
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        Cargado automáticamente desde tu perfil verificado.
                      </p>
                      {errors.hostName && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.hostName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="host-phone"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Teléfono / WhatsApp (verificado)
                      </label>
                      <input
                        id="host-phone"
                        type="tel"
                        readOnly
                        value={form.hostPhone}
                        placeholder="Sin número validado aún"
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg cursor-not-allowed tabular-nums focus:outline-none"
                      />
                      {form.hostPhone.replace(/\D/g, '').length >= 7 ? (
                        <p className="mt-1 text-[11px] text-[#64748B]">
                          Cargado automáticamente desde tu teléfono validado en el perfil.
                        </p>
                      ) : (
                        <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 flex flex-wrap items-center justify-between gap-2">
                          <span>Debes validar tu número de teléfono en tu perfil antes de publicar.</span>
                          <Link
                            href="/perfil?tab=identidad"
                            className="font-semibold text-[#0F1E36] underline hover:text-[#2B4C7E]"
                          >
                            Validar teléfono →
                          </Link>
                        </div>
                      )}
                      {errors.hostPhone && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.hostPhone}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="host-description"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Descripción breve del estado y equipamiento
                    </label>
                    <textarea
                      id="host-description"
                      rows={4}
                      value={form.description}
                      onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                      }
                      placeholder="Ej. Mantenimiento al día, aire acondicionado en perfecto estado, cauchos nuevos y entrega puntual en ciudad o aeropuerto."
                      className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                    {errors.description && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.description}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="host-plate"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Placa del vehículo
                    </label>
                    <input
                      id="host-plate"
                      type="text"
                      value={plate}
                      onChange={(e) => setPlate(e.target.value)}
                      placeholder="Ej. AB123CD"
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] uppercase"
                    />
                    {errors.plate && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.plate}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="host-photo"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Fotos reales del vehículo (mínimo 5 fotos obligatorias)
                      </label>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                          photoFiles.length >= 5
                            ? 'bg-[#F0FDFA] text-[#0086A8]'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {photoFiles.length} / 5 mínimas
                      </span>
                    </div>
                    <label
                      htmlFor="host-photo"
                      className="mt-1.5 flex items-center gap-3 px-4 py-3 border border-dashed border-[#CBD5E1] rounded-lg cursor-pointer hover:border-[#2B4C7E] bg-[#F8FAFC]"
                    >
                      <Upload className="w-4 h-4 text-[#2B4C7E] shrink-0" aria-hidden="true" />
                      <span className="text-xs text-[#0F1E36] truncate">
                        {photoFiles.length > 0
                          ? `${photoFiles.length} foto(s) cargada(s) · ${photoFiles.length < 5 ? `Faltan ${5 - photoFiles.length} obligatoria(s)` : 'Agregar más fotos'}`
                          : 'Seleccionar al menos 5 imágenes reales (JPEG, PNG o WebP)'}
                      </span>
                      <input
                        id="host-photo"
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const selected = Array.from(e.target.files ?? []);
                          e.target.value = '';
                          if (selected.length === 0) return;
                          setPhotoFiles((prev) => [...prev, ...selected]);
                          setPhotoPreviewUrls((prev) => [
                            ...prev,
                            ...selected.map((f) => URL.createObjectURL(f)),
                          ]);
                          setErrors((prev) => {
                            const next = { ...prev };
                            delete next.photo;
                            return next;
                          });
                        }}
                      />
                    </label>
                    {photoPreviewUrls.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-5 gap-2">
                        {photoPreviewUrls.map((url, idx) => (
                          <div
                            key={`${url}-${idx}`}
                            className="relative aspect-[16/10] rounded-lg overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC]"
                          >
                            <Image
                              src={url}
                              alt={`Foto ${idx + 1}`}
                              fill
                              unoptimized
                              sizes="120px"
                              className="object-cover"
                            />
                            <button
                              type="button"
                              aria-label={`Quitar foto ${idx + 1}`}
                              onClick={() => {
                                URL.revokeObjectURL(url);
                                setPhotoFiles((prev) => prev.filter((_, i) => i !== idx));
                                setPhotoPreviewUrls((prev) => prev.filter((_, i) => i !== idx));
                                setBannerIndex(0);
                              }}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {errors.photo && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.photo}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="kyv-title-doc"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Título de propiedad / Registro (KYV privado)
                      </label>
                      <label
                        htmlFor="kyv-title-doc"
                        className="mt-1.5 flex items-center gap-2.5 px-3.5 py-2.5 border border-dashed border-[#CBD5E1] rounded-lg cursor-pointer hover:border-[#2B4C7E] bg-[#F8FAFC]"
                      >
                        <Upload className="w-4 h-4 text-[#2B4C7E] shrink-0" aria-hidden="true" />
                        <span className="text-xs text-[#0F1E36] truncate">
                          {titleDocFile ? titleDocFile.name : 'Subir título (PDF o foto)'}
                        </span>
                        <input
                          id="kyv-title-doc"
                          type="file"
                          accept="image/*,.pdf"
                          className="sr-only"
                          onChange={(e) => setTitleDocFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                      {errors.titleDoc && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.titleDoc}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="kyv-rcv-doc"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Póliza RCV / Seguro vigente (KYV privado)
                      </label>
                      <label
                        htmlFor="kyv-rcv-doc"
                        className="mt-1.5 flex items-center gap-2.5 px-3.5 py-2.5 border border-dashed border-[#CBD5E1] rounded-lg cursor-pointer hover:border-[#2B4C7E] bg-[#F8FAFC]"
                      >
                        <Upload className="w-4 h-4 text-[#2B4C7E] shrink-0" aria-hidden="true" />
                        <span className="text-xs text-[#0F1E36] truncate">
                          {rcvDocFile ? rcvDocFile.name : 'Subir RCV / póliza (PDF o foto)'}
                        </span>
                        <input
                          id="kyv-rcv-doc"
                          type="file"
                          accept="image/*,.pdf"
                          className="sr-only"
                          onChange={(e) => setRcvDocFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                      {errors.rcvDoc && (
                        <p role="alert" className="mt-1 text-xs text-red-700">
                          {errors.rcvDoc}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-1">
                    <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#0F1E36]">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1]"
                      />
                      <span>
                        Acepto el <strong>Contrato de Términos y Condiciones de Anfitrión</strong>,
                        declaro que los documentos del vehículo son legítimos y entiendo que la
                        publicación quedará en revisión administrativa hasta ser aprobada.
                      </span>
                    </label>
                    {errors.terms && (
                      <p role="alert" className="mt-1 text-xs text-red-700">
                        {errors.terms}
                      </p>
                    )}
                  </div>
                </section>

                {publishNotice && (
                  <p role="alert" className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                    {publishNotice}
                  </p>
                )}

                <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                  <button
                    type="submit"
                    disabled={isPublishing || photoFiles.length < 5}
                    className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] disabled:opacity-50 disabled:cursor-not-allowed text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
                  >
                    {isPublishing
                      ? 'Subiendo fotos y enviando...'
                      : photoFiles.length < 5
                        ? `Carga 5 fotos mínimas (${photoFiles.length}/5)`
                        : 'Publicar vehículo ahora'}
                  </button>
                  <Link
                    href="/anfitriones"
                    className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-xl border border-[#CBD5E1] text-sm font-medium text-[#0F1E36] hover:bg-[#F8FAFC] transition-colors inline-flex items-center justify-center"
                  >
                    Volver a calculadora
                  </Link>
                </div>
              </form>

              {/* Right: Live preview & owner summary */}
              <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
                <div className="rounded-2xl border border-[#E2E8F0] overflow-hidden bg-white">
                  <div className="relative aspect-[16/9] w-full bg-[#F8FAFC] flex items-center justify-center">
                    {photoPreviewUrls.length > 0 ? (
                      <>
                        <Image
                          src={photoPreviewUrls[bannerIndex] ?? photoPreviewUrls[0]}
                          alt={`Banner del vehículo - foto ${bannerIndex + 1}`}
                          fill
                          unoptimized
                          sizes="(max-width: 1024px) 100vw, 480px"
                          className="object-cover"
                        />
                        {photoPreviewUrls.length > 1 && (
                          <>
                            <button
                              type="button"
                              aria-label="Foto anterior"
                              onClick={() =>
                                setBannerIndex(
                                  (prev) => (prev - 1 + photoPreviewUrls.length) % photoPreviewUrls.length
                                )
                              }
                              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center"
                            >
                              <ChevronLeft className="w-4 h-4 text-white" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Foto siguiente"
                              onClick={() =>
                                setBannerIndex((prev) => (prev + 1) % photoPreviewUrls.length)
                              }
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center"
                            >
                              <ChevronRight className="w-4 h-4 text-white" aria-hidden="true" />
                            </button>
                          </>
                        )}
                        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/60 text-white text-[11px] font-semibold tabular-nums">
                          {bannerIndex + 1} / {photoPreviewUrls.length}
                        </span>
                      </>
                    ) : (
                      <div className="px-6 text-center space-y-1.5">
                        <Upload className="w-6 h-6 text-[#94A3B8] mx-auto" aria-hidden="true" />
                        <p className="text-xs font-medium text-[#64748B]">
                          Sube al menos 5 fotos reales para ver el banner del vehículo
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="p-5">
                    <p className="text-xs text-[#64748B]">
                      Vista previa · {form.category} · {form.year || '2024'}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-bold text-[#0F1E36]">
                      {form.brand.trim() || form.model.trim()
                        ? `${form.brand.trim()} ${form.model.trim()}`.trim()
                        : 'Tu vehículo en RUEDALO'}
                    </h3>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {form.city.trim() || 'Ciudad'} · {form.transmission} ·{' '}
                      {form.fuel}
                    </p>

                    <div className="mt-4 pt-4 border-t border-[#E2E8F0] flex items-baseline justify-between tabular-nums">
                      <div>
                        <span className="font-display text-xl font-bold text-[#0F1E36]">
                          ${parsedRate}
                        </span>
                        <span className="text-xs text-[#64748B]"> / 24h</span>
                      </div>
                      <span className="text-xs font-semibold text-[#2B4C7E]">
                        Tu neto: ${hostNetDaily}/día (80%)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#0F1E36] text-white p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck
                      className="w-5 h-5 text-[#00B4D8] shrink-0"
                      aria-hidden="true"
                    />
                    <h3 className="font-display text-base font-bold">
                      Publicación sujeta a aprobación
                    </h3>
                  </div>
                  <p className="text-xs text-white/80 leading-relaxed">
                    Nuestro equipo validará tus documentos y la tarifa propuesta. Recibirás una notificación al aprobarse o si enviamos una contraoferta.
                  </p>
                  <ul className="space-y-2 text-xs text-white/80">
                    <li className="flex items-center gap-2">
                      <Check
                        className="w-3.5 h-3.5 text-[#00B4D8] shrink-0"
                        aria-hidden="true"
                      />
                      <span>Conductores con licencia e identidad verificada</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check
                        className="w-3.5 h-3.5 text-[#00B4D8] shrink-0"
                        aria-hidden="true"
                      />
                      <span>Depósito de garantía custodiado por RUEDALO</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check
                        className="w-3.5 h-3.5 text-[#00B4D8] shrink-0"
                        aria-hidden="true"
                      />
                      <span>Tus datos personales permanecen privados</span>
                    </li>
                  </ul>
                </div>
              </aside>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
