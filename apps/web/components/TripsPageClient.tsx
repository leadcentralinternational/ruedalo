'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Calendar, MapPin, Heart, ArrowRight } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import VehicleBookingModal from '@/components/VehicleBookingModal';
import TripExecutionPanel from '@/components/TripExecutionPanel';
import { useAuthStore } from '@/lib/use-auth-store';
import { useRuedaloStore } from '@/lib/use-ruedalo-store';
import { getDefaultTripDates, type Vehicle } from '@/lib/rental-logic';

export default function TripsPageClient() {
  const defaultDates = useMemo(() => getDefaultTripDates(), []);
  const { user, authLoading } = useAuthStore();
  const {
    favoriteVehicles,
    toggleFavorite,
    addBooking,
  } = useRuedaloStore();

  const [activeTab, setActiveTab] = useState<'reservas' | 'favoritos'>(
    'reservas'
  );
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-[clamp(1.85rem,3vw,2.6rem)] font-bold tracking-tight text-[#0F1E36]">
                Mis viajes y favoritos
              </h1>
              <p className="mt-1.5 text-sm text-[#64748B]">
                Consulta tus reservas confirmadas, el estado del depósito y los
                vehículos que guardaste.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Secciones de mis viajes"
              className="inline-grid grid-cols-2 gap-1 p-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'reservas'}
                onClick={() => setActiveTab('reservas')}
                className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                  activeTab === 'reservas'
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F1E36]'
                }`}
              >
                Reservas
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'favoritos'}
                onClick={() => setActiveTab('favoritos')}
                className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                  activeTab === 'favoritos'
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F1E36]'
                }`}
              >
                Favoritos ({favoriteVehicles.length})
              </button>
            </div>
          </div>

          <div className="mt-8">
            {activeTab === 'reservas' ? (
              <div className="space-y-6">
                {authLoading ? (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 space-y-4 animate-pulse">
                    <div className="h-6 w-56 rounded bg-[#E2E8F0]" />
                    <div className="h-4 w-80 max-w-full rounded bg-[#E2E8F0]" />
                    <div className="h-40 rounded-xl bg-white border border-[#E2E8F0]" />
                  </div>
                ) : user?.id ? (
                  <TripExecutionPanel userId={user.id} />
                ) : (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-16 text-center">
                    <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                      Inicia sesión para ver tus viajes
                    </h2>
                    <p className="mt-2 text-sm text-[#64748B] max-w-md mx-auto">
                      Ingresa a tu cuenta para consultar tus reservas, el chat con tu contraparte y las actas de entrega.
                    </p>
                    <Link
                      href="/ingresar"
                      className="mt-6 min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F1E36] text-white text-sm font-semibold hover:bg-[#2B4C7E] transition-colors inline-flex items-center gap-2"
                    >
                      <span>Iniciar sesión</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            ) : favoriteVehicles.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-16 text-center">
                <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                  No tienes vehículos guardados en favoritos
                </h2>
                <p className="mt-2 text-sm text-[#64748B] max-w-md mx-auto">
                  Marca el corazón en cualquier carro para guardarlo aquí y
                  compararlo cuando quieras.
                </p>
                <Link
                  href="/explorar"
                  className="mt-6 min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F1E36] text-white text-sm font-semibold hover:bg-[#2B4C7E] transition-colors inline-flex items-center gap-2"
                >
                  <span>Explorar vehículos</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {favoriteVehicles.map((vehicle) => (
                  <article
                    key={vehicle.id}
                    className="rounded-2xl border border-[#E2E8F0] overflow-hidden bg-white flex flex-col"
                  >
                    <div className="relative aspect-[4/3] bg-[#F8FAFC]">
                      {vehicle.imageUrl ? (
                        <Image
                          src={vehicle.imageUrl}
                          alt={vehicle.title}
                          fill
                          unoptimized
                          sizes="(max-width: 768px) 100vw, 380px"
                          referrerPolicy="no-referrer"
                          className="object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-[#94A3B8]">
                          Sin foto cargada
                        </div>
                      )}
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#64748B]">
                          {vehicle.category} · {vehicle.city}
                        </p>
                        <h2 className="mt-1 font-display text-base font-bold text-[#0F1E36]">
                          {vehicle.title}
                        </h2>
                        <p className="mt-1 text-sm font-semibold text-[#0F1E36] tabular-nums">
                          ${vehicle.dailyRate} / día
                        </p>
                      </div>
                      <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedVehicle(vehicle)}
                          className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] text-white text-xs font-semibold hover:bg-[#2B4C7E] transition-colors"
                        >
                          Ver y reservar
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(vehicle.id)}
                          className="min-h-[40px] px-3 py-2 text-xs text-[#64748B] hover:text-[#0F1E36] inline-flex items-center gap-1.5"
                        >
                          <Heart
                            className="w-3.5 h-3.5 fill-current"
                            aria-hidden="true"
                          />
                          <span>Quitar</span>
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer />

      {selectedVehicle && (
        <VehicleBookingModal
          vehicle={selectedVehicle}
          initialStartDate={defaultDates.startDate}
          initialEndDate={defaultDates.endDate}
          onClose={() => setSelectedVehicle(null)}
          onConfirmBooking={addBooking}
        />
      )}
    </div>
  );
}
