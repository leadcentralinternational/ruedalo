'use client';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { Search, MapPin, Calendar, X } from 'lucide-react';
import { POPULAR_CITIES } from '@/lib/catalog';

interface HeroSearchProps {
  query: string;
  startDate: string;
  endDate: string;
  dateError: string | null;
  onQueryChange: (value: string) => void;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  onSearchSubmit: () => void;
}

export default function HeroSearch({
  query,
  startDate,
  endDate,
  dateError,
  onQueryChange,
  onStartDateChange,
  onEndDateChange,
  onSearchSubmit,
}: HeroSearchProps) {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const locationWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        locationWrapperRef.current &&
        !locationWrapperRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const filteredCities = POPULAR_CITIES.filter((city) =>
    city.toLowerCase().includes(query.trim().toLowerCase())
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    onSearchSubmit();
  };

  return (
    <section
      id="inicio"
      className="bg-white pt-7 pb-12 sm:pt-10 sm:pb-14"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        {/* Headline & value proposition */}
        <div className="max-w-4xl">
          <h1 className="font-display text-[clamp(2rem,3.3vw,3.1rem)] leading-[1.1] font-bold tracking-tight text-[#0F1E36] text-balance">
            Alquila el carro exacto que necesitas, directo de su dueño
          </h1>
          <p className="mt-3 text-base sm:text-[17px] text-[#64748B] leading-relaxed max-w-2xl">
            Sin filas en agencias ni cargos ocultos. Reserva vehículos
            verificados con pago en custodia y depósito reembolsable.
          </p>
        </div>

        {/* Turo-style modular search bar */}
        <form
          onSubmit={handleSubmit}
          aria-label="Buscar vehículos disponibles"
          className="mt-6 bg-white border border-[#CBD5E1] rounded-2xl p-2 shadow-[0_14px_34px_-16px_rgba(15,30,54,0.14)]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center">
            {/* Where */}
            <div
              ref={locationWrapperRef}
              className="relative lg:col-span-5 px-3 py-2 rounded-xl hover:bg-[#F8FAFC] transition-colors"
            >
              <label
                htmlFor="search-location"
                className="block text-xs font-semibold text-[#0F1E36]"
              >
                Dónde
              </label>
              <div className="mt-1 flex items-center gap-2">
                <MapPin
                  className="w-4 h-4 text-[#2B4C7E] shrink-0"
                  aria-hidden="true"
                />
                <input
                  id="search-location"
                  type="text"
                  value={query}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    onQueryChange(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder="Ciudad, aeropuerto o modelo"
                  autoComplete="off"
                  className="w-full bg-transparent text-sm text-[#0F1E36] placeholder:text-[#64748B] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => onQueryChange('')}
                    aria-label="Limpiar búsqueda de ubicación"
                    className="p-1 text-[#64748B] hover:text-[#0F1E36] rounded"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {showSuggestions && filteredCities.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Destinos populares"
                  className="absolute left-0 right-0 top-full mt-2 z-30 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_12px_28px_-12px_rgba(15,30,54,0.18)] py-1.5"
                >
                  {filteredCities.map((city) => (
                    <button
                      key={city}
                      type="button"
                      role="option"
                      aria-selected={query === city}
                      onClick={() => {
                        onQueryChange(city);
                        setShowSuggestions(false);
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-sm text-[#0F1E36] hover:bg-[#F8FAFC] flex items-center gap-2.5 transition-colors"
                    >
                      <MapPin
                        className="w-4 h-4 text-[#64748B] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{city}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Divider */}
            <div className="hidden lg:block lg:col-span-5 border-x border-[#E2E8F0] px-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="py-2 px-2 rounded-xl hover:bg-[#F8FAFC] transition-colors">
                  <label
                    htmlFor="search-start-desktop"
                    className="block text-xs font-semibold text-[#0F1E36]"
                  >
                    Desde
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <Calendar
                      className="w-4 h-4 text-[#2B4C7E] shrink-0"
                      aria-hidden="true"
                    />
                    <input
                      id="search-start-desktop"
                      type="date"
                      value={startDate}
                      onChange={(e) => onStartDateChange(e.target.value)}
                      className="w-full bg-transparent text-sm text-[#0F1E36] tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
                <div className="py-2 px-2 rounded-xl hover:bg-[#F8FAFC] transition-colors">
                  <label
                    htmlFor="search-end-desktop"
                    className="block text-xs font-semibold text-[#0F1E36]"
                  >
                    Hasta
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <Calendar
                      className="w-4 h-4 text-[#2B4C7E] shrink-0"
                      aria-hidden="true"
                    />
                    <input
                      id="search-end-desktop"
                      type="date"
                      value={endDate}
                      onChange={(e) => onEndDateChange(e.target.value)}
                      className="w-full bg-transparent text-sm text-[#0F1E36] tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile date inputs */}
            <div className="grid grid-cols-2 gap-2 lg:hidden border-t border-[#E2E8F0] pt-2">
              <div className="px-3 py-2 rounded-xl bg-[#F8FAFC]">
                <label
                  htmlFor="search-start-mobile"
                  className="block text-xs font-semibold text-[#0F1E36]"
                >
                  Desde
                </label>
                <input
                  id="search-start-mobile"
                  type="date"
                  value={startDate}
                  onChange={(e) => onStartDateChange(e.target.value)}
                  className="mt-1 w-full bg-transparent text-sm text-[#0F1E36] tabular-nums focus:outline-none"
                />
              </div>
              <div className="px-3 py-2 rounded-xl bg-[#F8FAFC]">
                <label
                  htmlFor="search-end-mobile"
                  className="block text-xs font-semibold text-[#0F1E36]"
                >
                  Hasta
                </label>
                <input
                  id="search-end-mobile"
                  type="date"
                  value={endDate}
                  onChange={(e) => onEndDateChange(e.target.value)}
                  className="mt-1 w-full bg-transparent text-sm text-[#0F1E36] tabular-nums focus:outline-none"
                />
              </div>
            </div>

            {/* Submit button */}
            <div className="lg:col-span-2 flex">
              <button
                type="submit"
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Buscar</span>
              </button>
            </div>
          </div>
        </form>

        {dateError && (
          <p role="alert" className="mt-2.5 text-sm text-red-700 font-medium">
            {dateError}
          </p>
        )}

        {/* Quiet unboxed trust metadata line */}
        <div className="mt-3.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#64748B]">
          <span>Pago protegido por RUEDALO</span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span>Depósito reembolsable en 48 h</span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span>Entrega en aeropuerto o ciudad</span>
        </div>

        {/* Clean 16:9 editorial hero visual */}
        <div className="mt-6 relative aspect-[16/9] max-h-[380px] w-full overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]">
          <Image
            src="/images/hero_coastal_suv.jpg"
            alt="SUV blanca estacionada frente a la costa lista para alquilar en RUEDALO"
            fill
            priority
            sizes="(max-width: 1200px) 100vw, 1200px"
            referrerPolicy="no-referrer"
            className="object-cover object-center"
          />
        </div>
      </div>
    </section>
  );
}
