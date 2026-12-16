'use client';

import { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, MapPin, Calendar, X } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import VehicleGrid from '@/components/VehicleGrid';
import VehicleBookingModal from '@/components/VehicleBookingModal';
import { useRuedaloStore } from '@/lib/use-ruedalo-store';
import { VEHICLE_CATEGORIES } from '@/lib/catalog';
import {
  calculateTripDays,
  filterAndSortVehicles,
  getDefaultTripDates,
  type SortOption,
  type Vehicle,
  type VehicleCategory,
} from '@/lib/rental-logic';

export default function ExplorePageClient() {
  const searchParams = useSearchParams();
  const defaultDates = useMemo(() => getDefaultTripDates(), []);
  const { allVehicles, isVehicleAvailable, favoriteIds, toggleFavorite, addBooking } =
    useRuedaloStore();

  const initialCity = searchParams.get('ciudad') ?? '';
  const rawCategory = searchParams.get('categoria') as VehicleCategory | null;
  const initialCategory: VehicleCategory =
    rawCategory && VEHICLE_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : 'Todos';

  const [query, setQuery] = useState(initialCity);
  const [startDate, setStartDate] = useState(defaultDates.startDate);
  const [endDate, setEndDate] = useState(defaultDates.endDate);
  const [dateError, setDateError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] =
    useState<VehicleCategory>(initialCategory);
  const [sortBy, setSortBy] = useState<SortOption>('recomendados');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);

  useEffect(() => {
    setQuery(initialCity);
    setSelectedCategory(initialCategory);
  }, [initialCity, initialCategory]);

  const filteredVehicles = useMemo(
    () =>
      filterAndSortVehicles(allVehicles, {
        query,
        category: selectedCategory,
        sortBy,
        favoritesOnly,
        favoriteIds,
      }).filter((v) => isVehicleAvailable(v.id, startDate, endDate)),
    [
      allVehicles,
      isVehicleAvailable,
      startDate,
      endDate,
      query,
      selectedCategory,
      sortBy,
      favoritesOnly,
      favoriteIds,
    ]
  );

  const tripDays = calculateTripDays(startDate, endDate);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tripDays < 1) {
      setDateError('La fecha de devolución debe ser posterior a la de retiro.');
      return;
    }
    setDateError(null);
  };

  const handleClearFilters = () => {
    setQuery('');
    setSelectedCategory('Todos');
    setFavoritesOnly(false);
    setSortBy('recomendados');
    setDateError(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1">
        {/* Compact search header */}
        <section className="bg-[#F8FAFC] border-b border-[#E2E8F0] py-8 sm:py-10">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Explorar flota verificada
            </h1>
            <p className="mt-1.5 text-sm text-[#64748B]">
              Encuentra carros disponibles por ciudad, aeropuerto o categoría y
              reserva con pago protegido.
            </p>

            <form
              onSubmit={handleSubmit}
              aria-label="Filtrar búsqueda de vehículos"
              className="mt-5 bg-white border border-[#CBD5E1] rounded-2xl p-2"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center">
                <div className="lg:col-span-5 px-3 py-1.5 flex items-center gap-2">
                  <MapPin
                    className="w-4 h-4 text-[#2B4C7E] shrink-0"
                    aria-hidden="true"
                  />
                  <label htmlFor="explore-location" className="sr-only">
                    Ciudad, aeropuerto o modelo
                  </label>
                  <input
                    id="explore-location"
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Ciudad, aeropuerto o modelo"
                    className="w-full min-h-[40px] bg-transparent text-sm text-[#0F1E36] placeholder:text-[#64748B] focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Limpiar búsqueda"
                      className="p-1 text-[#64748B] hover:text-[#0F1E36]"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="lg:col-span-5 grid grid-cols-2 gap-2 lg:border-x lg:border-[#E2E8F0] lg:px-3">
                  <div className="flex items-center gap-2 px-2 py-1">
                    <Calendar
                      className="w-4 h-4 text-[#2B4C7E] shrink-0 hidden sm:block"
                      aria-hidden="true"
                    />
                    <div className="w-full">
                      <label
                        htmlFor="explore-start"
                        className="block text-[11px] font-semibold text-[#64748B]"
                      >
                        Desde
                      </label>
                      <input
                        id="explore-start"
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full bg-transparent text-sm text-[#0F1E36] tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 px-2 py-1">
                    <Calendar
                      className="w-4 h-4 text-[#2B4C7E] shrink-0 hidden sm:block"
                      aria-hidden="true"
                    />
                    <div className="w-full">
                      <label
                        htmlFor="explore-end"
                        className="block text-[11px] font-semibold text-[#64748B]"
                      >
                        Hasta
                      </label>
                      <input
                        id="explore-end"
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full bg-transparent text-sm text-[#0F1E36] tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-2">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Aplicar</span>
                  </button>
                </div>
              </div>
            </form>

            {dateError && (
              <p role="alert" className="mt-2 text-xs text-red-700 font-medium">
                {dateError}
              </p>
            )}
          </div>
        </section>

        <VehicleGrid
          vehicles={filteredVehicles}
          selectedCategory={selectedCategory}
          sortBy={sortBy}
          favoritesOnly={favoritesOnly}
          favoriteIds={favoriteIds}
          tripDays={tripDays > 0 ? tripDays : 1}
          activeQuery={query}
          onCategoryChange={setSelectedCategory}
          onSortChange={setSortBy}
          onToggleFavoritesOnly={() => setFavoritesOnly((prev) => !prev)}
          onToggleFavorite={toggleFavorite}
          onSelectVehicle={(vehicle) => setSelectedVehicle(vehicle)}
          onClearFilters={handleClearFilters}
        />
      </main>

      <Footer />

      {selectedVehicle && (
        <VehicleBookingModal
          vehicle={selectedVehicle}
          initialStartDate={startDate}
          initialEndDate={endDate}
          onClose={() => setSelectedVehicle(null)}
          onConfirmBooking={addBooking}
        />
      )}
    </div>
  );
}
