'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, ShieldCheck, ArrowRight, Check, Upload } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { uploadVehiclePhotoToR2 } from '@/lib/storage-client';
import { useRuedaloStore } from '@/lib/use-ruedalo-store';
import {
  calculateHostEarnings,
  validateHostListingForm,
  type FuelType,
  type HostListingFormInput,
  type TransmissionType,
  type Vehicle,
  type VehicleCategory,
} from '@/lib/rental-logic';
import { CATEGORY_FALLBACK_IMAGE, POPULAR_CITIES } from '@/lib/catalog';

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
  const { publishVehicle } = useRuedaloStore();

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
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [publishedVehicle, setPublishedVehicle] = useState<Vehicle | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);

  const parsedRate = Number(form.dailyRate) || 0;
  const hostNetDaily = Math.round(parsedRate * 0.8);
  const monthlyEstimate = calculateHostEarnings({
    dailyRate: parsedRate,
    daysPerMonth: 12,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishNotice(null);
    const validationErrors = validateHostListingForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsPublishing(true);
    const rateNum = Math.round(Number(form.dailyRate));
    const yearNum = Number(form.year);
    const seatsNum = Math.max(2, Math.min(9, Number(form.seats) || 5));
    const localVehicleId = `veh-host-${Date.now()}`;

    let finalImageUrl = CATEGORY_FALLBACK_IMAGE[form.category];
    let uploadedObjectKey: string | null = null;

    try {
      if (photoFile) {
        const uploaded = await uploadVehiclePhotoToR2({
          vehicleId: localVehicleId,
          file: photoFile,
        });
        uploadedObjectKey = uploaded.objectKey;
        if (uploaded.publicUrl.startsWith('http')) {
          finalImageUrl = uploaded.publicUrl;
        }
      }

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
            plate: `TMP-${Date.now().toString().slice(-6)}`,
            body_type: bodyTypeMap[form.category] ?? 'sedan',
            transmission: form.transmission === 'Automático' ? 'automatic' : 'manual',
            fuel_type: form.fuel,
            seats: seatsNum,
            city: form.city.trim(),
            airport_delivery_available: form.airportDelivery,
            daily_rate_usd: rateNum,
            security_deposit_usd: Math.max(120, Math.round(rateNum * 2)),
          })
          .select('id')
          .single();

        if (!vehErr && insertedVehicle && uploadedObjectKey) {
          await supabase.from('vehicle_photos').insert({
            vehicle_id: insertedVehicle.id,
            object_key: uploadedObjectKey,
            public_url: finalImageUrl,
            is_cover: true,
            sort_order: 0,
          });
        }
      }
    } catch (err) {
      setPublishNotice(
        err instanceof Error
          ? err.message
          : 'Se publicó en vista previa local; revisa la conexión de almacenamiento.'
      );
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
      imageUrl: photoPreviewUrl ?? finalImageUrl,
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

    publishVehicle(newVehicle);
    setPublishedVehicle(newVehicle);
    setErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
                    Publicación activa
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[#0F1E36]">
                    {publishedVehicle.title} {publishedVehicle.year} ya está
                    disponible
                  </h2>
                  <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
                    Tu vehículo ya aparece en el catálogo de{' '}
                    <span className="font-medium text-[#0F1E36]">
                      {publishedVehicle.city}
                    </span>{' '}
                    por{' '}
                    <span className="font-medium text-[#0F1E36] tabular-nums">
                      ${publishedVehicle.dailyRate}/día
                    </span>{' '}
                    (recibes{' '}
                    <span className="font-medium text-[#0F1E36] tabular-nums">
                      ${Math.round(publishedVehicle.dailyRate * 0.8)}/día
                    </span>{' '}
                    netos).
                  </p>
                </div>
              </div>

              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <Link
                  href="/explorar"
                  className="min-h-[46px] px-6 py-3 rounded-xl bg-[#0F1E36] text-white text-sm font-semibold hover:bg-[#2B4C7E] transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>Ver en el catálogo</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setPublishedVehicle(null);
                    setForm({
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
                      hostName: '',
                      hostPhone: '',
                      description: '',
                    });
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
                        value={form.fuel}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            fuel: e.target.value as FuelType,
                          })
                        }
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      >
                        <option value="Gasolina">Gasolina</option>
                        <option value="Híbrido">Híbrido</option>
                        <option value="Eléctrico">Eléctrico</option>
                      </select>
                    </div>
                  </div>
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
                        Tarifa diaria (USD)
                      </label>
                      <input
                        id="host-rate"
                        type="number"
                        min={20}
                        max={500}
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
                          Recibes ${hostNetDaily}/día netos (80%)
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
                        Nombre del propietario
                      </label>
                      <input
                        id="host-name"
                        type="text"
                        value={form.hostName}
                        onChange={(e) =>
                          setForm({ ...form, hostName: e.target.value })
                        }
                        placeholder="Ej. María González"
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      />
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
                        Teléfono / WhatsApp
                      </label>
                      <input
                        id="host-phone"
                        type="tel"
                        value={form.hostPhone}
                        onChange={(e) =>
                          setForm({ ...form, hostPhone: e.target.value })
                        }
                        placeholder="+58 414 555 8899"
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      />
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
                      htmlFor="host-photo"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Foto principal del vehículo (subida directa a Cloudflare R2)
                    </label>
                    <label
                      htmlFor="host-photo"
                      className="mt-1.5 flex items-center gap-3 px-4 py-3 border border-dashed border-[#CBD5E1] rounded-lg cursor-pointer hover:border-[#2B4C7E] bg-[#F8FAFC]"
                    >
                      <Upload className="w-4 h-4 text-[#2B4C7E] shrink-0" aria-hidden="true" />
                      <span className="text-xs text-[#0F1E36] truncate">
                        {photoFile
                          ? `Seleccionada: ${photoFile.name}`
                          : 'Seleccionar imagen JPEG, PNG o WebP'}
                      </span>
                      <input
                        id="host-photo"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          setPhotoFile(file);
                          if (file) {
                            setPhotoPreviewUrl(URL.createObjectURL(file));
                          }
                        }}
                      />
                    </label>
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
                    disabled={isPublishing}
                    className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] disabled:opacity-60 text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
                  >
                    {isPublishing ? 'Subiendo foto y publicando...' : 'Publicar vehículo ahora'}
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
                  <div className="relative aspect-[4/3] w-full bg-[#F8FAFC]">
                    <Image
                      src={CATEGORY_FALLBACK_IMAGE[form.category]}
                      alt={`Vista previa categoría ${form.category}`}
                      fill
                      sizes="(max-width: 1024px) 100vw, 480px"
                      referrerPolicy="no-referrer"
                      className="object-cover"
                    />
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
                        <span className="text-xs text-[#64748B]"> / día</span>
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
                      Estimación con 12 días al mes
                    </h3>
                  </div>
                  <div className="flex items-baseline justify-between border-b border-white/15 pb-3 tabular-nums">
                    <span className="text-sm text-white/75">
                      Ingreso neto mensual (80%)
                    </span>
                    <span className="font-display text-2xl font-bold text-[#00B4D8]">
                      ${monthlyEstimate.netMonthly.toLocaleString('es-VE')}
                    </span>
                  </div>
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
