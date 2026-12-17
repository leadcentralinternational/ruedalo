'use client';

import Image from 'next/image';
import { Car, Heart, Star, ArrowRight } from 'lucide-react';
import {
  type SortOption,
  type Vehicle,
  type VehicleCategory,
} from '@/lib/rental-logic';
import { VEHICLE_CATEGORIES } from '@/lib/catalog';

interface VehicleGridProps {
  vehicles: Vehicle[];
  selectedCategory: VehicleCategory;
  sortBy: SortOption;
  favoritesOnly: boolean;
  favoriteIds: string[];
  tripDays: number;
  activeQuery: string;
  onCategoryChange: (category: VehicleCategory) => void;
  onSortChange: (sort: SortOption) => void;
  onToggleFavoritesOnly: () => void;
  onToggleFavorite: (vehicleId: string) => void;
  onSelectVehicle: (vehicle: Vehicle) => void;
  onClearFilters: () => void;
}

export default function VehicleGrid({
  vehicles,
  selectedCategory,
  sortBy,
  favoritesOnly,
  favoriteIds,
  tripDays,
  activeQuery,
  onCategoryChange,
  onSortChange,
  onToggleFavoritesOnly,
  onToggleFavorite,
  onSelectVehicle,
  onClearFilters,
}: VehicleGridProps) {
  const safeDays = Math.max(1, tripDays);
  const hasActiveFilter =
    selectedCategory !== 'Todos' || favoritesOnly || activeQuery.trim().length > 0;

  return (
    <section
      id="explorar"
      className="bg-white py-12 sm:py-16 border-t border-[#E2E8F0]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        {/* Section title and results count */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Explora vehículos disponibles
            </h2>
            <p
              data-testid="results-summary"
              className="mt-1 text-sm text-[#64748B] tabular-nums"
            >
              {vehicles.length === 1
                ? '1 carro disponible'
                : `${vehicles.length} carros disponibles`}
              {activeQuery.trim() ? ` para “${activeQuery.trim()}”` : ''}
              {' · '}
              Tarifas calculadas para {safeDays}{' '}
              {safeDays === 1 ? 'día' : 'días'}
            </p>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            <button
              type="button"
              onClick={onToggleFavoritesOnly}
              aria-pressed={favoritesOnly}
              className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                favoritesOnly
                  ? 'bg-[#0F1E36] text-white border-[#0F1E36]'
                  : 'bg-white text-[#0F1E36] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              <Heart
                className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span className="tabular-nums">
                Solo favoritos ({favoriteIds.length})
              </span>
            </button>

            <label className="sr-only" htmlFor="sort-vehicles">
              Ordenar vehículos
            </label>
            <select
              id="sort-vehicles"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="min-h-[40px] pl-3.5 pr-8 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
            >
              <option value="recomendados">Orden: Recomendados</option>
              <option value="precio_asc">Precio: menor a mayor</option>
              <option value="precio_desc">Precio: mayor a menor</option>
              <option value="rating">Mejor valorados</option>
            </select>
          </div>
        </div>

        {/* Category segmented filter bar */}
        <div
          role="tablist"
          aria-label="Filtrar por categoría de vehículo"
          className="mt-6 flex items-center gap-2 overflow-x-auto pb-2"
        >
          {VEHICLE_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onCategoryChange(category)}
                className={`min-h-[40px] px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#0F1E36] text-white'
                    : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36] hover:bg-[#E2E8F0]/60'
                }`}
              >
                {category}
              </button>
            );
          })}
          {hasActiveFilter && (
            <button
              type="button"
              onClick={onClearFilters}
              className="min-h-[40px] px-3 py-2 text-sm font-medium text-[#2B4C7E] hover:text-[#0F1E36] underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Limpiar filtros
            </button>
          )}
        </div>

        {/* Empty state or 3-column uniform vehicle grid */}
        {vehicles.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-14 text-center">
            <h3 className="font-display text-lg font-semibold text-[#0F1E36]">
              No encontramos carros con estos filtros
            </h3>
            <p className="mt-2 text-sm text-[#64748B] max-w-md mx-auto">
              Prueba con otra ciudad, cambia la categoría o revisa toda la flota
              verificada disponible hoy.
            </p>
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-6 px-5 py-2.5 rounded-lg bg-[#0F1E36] text-white text-sm font-medium hover:bg-[#2B4C7E] transition-colors"
            >
              Mostrar todos los carros
            </button>
          </div>
        ) : (
          <div
            data-testid="vehicle-grid"
            className="mt-7 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7"
          >
            {vehicles.map((vehicle, idx) => {
              const isFavorite = favoriteIds.includes(vehicle.id);
              const tripEstimate = vehicle.dailyRate * safeDays;

              return (
                <article
                  key={vehicle.id}
                  data-testid="vehicle-card"
                  className="group bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden flex flex-col hover:border-[#2B4C7E]/45 hover:-translate-y-0.5 transition-all duration-200"
                >
                  {/* 4:3 clean vehicle media */}
                  <div className="relative aspect-[4/3] w-full bg-[#F1F5F9] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onSelectVehicle(vehicle)}
                      aria-label={`Ver detalles de ${vehicle.title}`}
                      className="block w-full h-full relative focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#00B4D8]"
                    >
                      {vehicle.imageUrl ? (
                        <Image
                          src={vehicle.imageUrl}
                          alt={`${vehicle.title} ${vehicle.year} en ${vehicle.city}`}
                          fill
                          unoptimized
                          priority={idx < 3}
                          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                          referrerPolicy="no-referrer"
                          className="object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[#94A3B8]">
                          <Car className="w-8 h-8" aria-hidden="true" />
                          <span className="text-xs font-medium">Sin foto cargada</span>
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleFavorite(vehicle.id)}
                      aria-label={
                        isFavorite
                          ? `Quitar ${vehicle.title} de favoritos`
                          : `Guardar ${vehicle.title} en favoritos`
                      }
                      aria-pressed={isFavorite}
                      className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/95 border border-[#E2E8F0] flex items-center justify-center text-[#0F1E36] hover:bg-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B4D8]"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isFavorite
                            ? 'fill-[#00B4D8] text-[#00B4D8]'
                            : 'text-[#0F1E36]'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* Clean metadata body — zero pill badges */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
                        <span>
                          {vehicle.category} · {vehicle.year}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#0F1E36] tabular-nums">
                          <Star
                            className="w-3.5 h-3.5 fill-[#00B4D8] text-[#00B4D8]"
                            aria-hidden="true"
                          />
                          {vehicle.rating.toFixed(2)} ({vehicle.tripsCount})
                        </span>
                      </div>

                      <h3 className="mt-1.5 font-display text-[17px] font-semibold text-[#0F1E36] leading-snug">
                        <button
                          type="button"
                          onClick={() => onSelectVehicle(vehicle)}
                          className="text-left hover:text-[#2B4C7E] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B4D8] rounded"
                        >
                          {vehicle.title}
                        </button>
                      </h3>

                      <p className="mt-1.5 text-xs text-[#64748B] truncate">
                        {vehicle.city} · {vehicle.transmission} · {vehicle.fuel}
                      </p>
                    </div>

                    {/* Aligned price baseline */}
                    <div className="pt-4 border-t border-[#E2E8F0] flex items-end justify-between gap-3">
                      <div className="tabular-nums">
                        <div className="flex items-baseline gap-1">
                          <span className="font-display text-lg font-bold text-[#0F1E36]">
                            ${vehicle.dailyRate}
                          </span>
                          <span className="text-xs text-[#64748B]">/ día</span>
                        </div>
                        <p className="text-xs text-[#64748B]">
                          ${tripEstimate} est. por {safeDays}{' '}
                          {safeDays === 1 ? 'día' : 'días'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectVehicle(vehicle)}
                        className="min-h-[40px] px-3.5 py-2 text-sm font-semibold text-[#2B4C7E] hover:text-[#0F1E36] hover:bg-[#F8FAFC] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Ver detalles</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
