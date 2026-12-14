'use client';

import { useState, useMemo } from 'react';
import Navbar from '@/components/Navbar';
import HeroSearch from '@/components/HeroSearch';
import VehicleGrid from '@/components/VehicleGrid';
import HowItWorksSection from '@/components/HowItWorksSection';
import HostSection from '@/components/HostSection';
import Footer from '@/components/Footer';
import VehicleBookingModal from '@/components/VehicleBookingModal';
import { useRuedaloStore } from '@/lib/use-ruedalo-store';
import {
  calculateTripDays,
  filterAndSortVehicles,
  getDefaultTripDates,
  type SortOption,
  type Vehicle,
  type VehicleCategory,
} from '@/lib/rental-logic';

export default function RentaloMarketplace() {
  const defaultDates = useMemo(() => getDefaultTripDates(), []);
  const { allVehicles, isVehicleAvailable, favoriteIds, toggleFavorite, addBooking } =
    useRuedaloStore();

  const [query, setQuery] = useState('');
  const [startDate, setStartDate] = useState(defaultDates.startDate);
  const [endDate, setEndDate] = useState(defaultDates.endDate);
  const [dateError, setDateError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] =
    useState<VehicleCategory>('Todos');
  const [sortBy, setSortBy] = useState<SortOption>('recomendados');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);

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

  const handleSearchSubmit = () => {
    if (tripDays < 1) {
      setDateError('La fecha de devolución debe ser posterior a la de retiro.');
      return;
    }
    setDateError(null);
    const el = document.getElementById('explorar');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    if (calculateTripDays(nextStart, endDate) >= 1) {
      setDateError(null);
    }
  };

  const handleEndDateChange = (nextEnd: string) => {
    setEndDate(nextEnd);
    if (calculateTripDays(startDate, nextEnd) >= 1) {
      setDateError(null);
    }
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
        <HeroSearch
          query={query}
          startDate={startDate}
          endDate={endDate}
          dateError={dateError}
          onQueryChange={setQuery}
          onStartDateChange={handleStartDateChange}
          onEndDateChange={handleEndDateChange}
          onSearchSubmit={handleSearchSubmit}
        />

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

        <HowItWorksSection />

        <HostSection />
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
