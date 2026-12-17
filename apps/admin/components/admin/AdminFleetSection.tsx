'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { Search, Star, X, Plane } from 'lucide-react';
import {
  filterAdminVehicles,
  formatCurrencyUsd,
  validateAdminVehicleForm,
  type AdminVehicle,
  type AdminVehicleFormInput,
  type FleetOperationalStatus,
} from '@/lib/admin-logic';
import { CATEGORY_FALLBACK_IMAGE, POPULAR_CITIES } from '@/lib/catalog';
import type { VehicleCategory } from '@/lib/rental-logic';
import { DecisionStatusLabel, FleetStatusLabel } from './AdminStatusText';

interface AdminFleetSectionProps {
  vehicles: AdminVehicle[];
  onAddVehicle: (vehicle: AdminVehicle) => void;
  onUpdateVehicleStatus: (
    vehicleId: string,
    status: FleetOperationalStatus
  ) => void;
  onUpdateDailyRate: (vehicleId: string, dailyRate: number) => void;
  openAddDrawer: boolean;
  onCloseAddDrawer: () => void;
}

const FLEET_CATEGORIES: (
  | 'Todos'
  | Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>
)[] = ['Todos', 'SUV', 'Eléctricos', '4x4', 'Sedán', 'Deportivos'];

const FLEET_STATUSES: ('Todos' | FleetOperationalStatus)[] = [
  'Todos',
  'Activo',
  'En revisión',
  'Mantenimiento',
  'Pausado',
];

const INITIAL_VEHICLE_FORM: AdminVehicleFormInput = {
  brand: '',
  model: '',
  year: '2025',
  plateNumber: '',
  city: 'Caracas',
  category: 'SUV',
  dailyRate: '85',
  depositAmount: '180',
  hostName: '',
  insuranceProvider: 'Protección RUEDALO Total',
  airportDelivery: true,
};

export default function AdminFleetSection({
  vehicles,
  onAddVehicle,
  onUpdateVehicleStatus,
  onUpdateDailyRate,
  openAddDrawer,
  onCloseAddDrawer,
}: AdminFleetSectionProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    'Todos' | Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>
  >('Todos');
  const [statusFilter, setStatusFilter] = useState<
    'Todos' | FleetOperationalStatus
  >('Todos');

  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(
    null
  );
  const [rateDraft, setRateDraft] = useState('');
  const [rateFeedback, setRateFeedback] = useState<string | null>(null);

  const [form, setForm] = useState<AdminVehicleFormInput>(INITIAL_VEHICLE_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const filteredVehicles = useMemo(
    () =>
      filterAdminVehicles(vehicles, {
        query,
        category: categoryFilter,
        status: statusFilter,
      }),
    [vehicles, query, categoryFilter, statusFilter]
  );

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId]
  );

  const openVehicleDetail = (vehicle: AdminVehicle) => {
    setSelectedVehicleId(vehicle.id);
    setRateDraft(String(vehicle.dailyRate));
    setRateFeedback(null);
  };

  const handleSaveRate = () => {
    if (!selectedVehicle) return;
    const parsed = Number(rateDraft);
    if (Number.isNaN(parsed) || parsed < 20 || parsed > 600) {
      setRateFeedback('Ingresa una tarifa entre $20 y $600.');
      return;
    }
    onUpdateDailyRate(selectedVehicle.id, Math.round(parsed));
    setRateFeedback('Tarifa actualizada en el catálogo.');
  };

  const handleSubmitNewVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateAdminVehicleForm(form);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    const dailyRate = Math.round(Number(form.dailyRate));
    const depositAmount = Math.round(Number(form.depositAmount));
    const year = Number(form.year);

    const newVehicle: AdminVehicle = {
      id: `veh-adm-${Date.now()}`,
      title: `${form.brand.trim()} ${form.model.trim()}`,
      brand: form.brand.trim(),
      model: form.model.trim(),
      year,
      category: form.category,
      city: form.city,
      airportDelivery: form.airportDelivery,
      dailyRate,
      depositAmount,
      rating: 5.0,
      tripsCount: 0,
      seats: 5,
      transmission: 'Automático',
      fuel: form.category === 'Eléctricos' ? 'Eléctrico' : 'Gasolina',
      mileagePolicy: '300 km/día incluidos',
      imageUrl: CATEGORY_FALLBACK_IMAGE[form.category],
      hostName: form.hostName.trim(),
      hostTrips: 1,
      hostResponseMinutes: 10,
      instantBook: true,
      pickupZone: `${form.city} · Punto verificado por operaciones`,
      description:
        'Vehículo incorporado desde el panel administrativo con inspección verificada.',
      features: [
        'Inspección administrativa aprobada',
        'Documentación INTT al día',
      ],
      plateNumber: form.plateNumber.trim().toUpperCase(),
      operationalStatus: 'Activo',
      documentStatus: 'verificado',
      insuranceProvider: form.insuranceProvider.trim(),
      monthlyRevenueUsd: 0,
      isUserListed: true,
    };

    onAddVehicle(newVehicle);
    setForm(INITIAL_VEHICLE_FORM);
    setFormErrors({});
    onCloseAddDrawer();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
          Flota y vehículos
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Administra disponibilidad, tarifas diarias, pólizas y estado operativo de los carros publicados.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="fleet-search" className="sr-only">
              Buscar vehículos por modelo, placa, ciudad o anfitrión
            </label>
            <Search
              className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="fleet-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por marca, modelo, placa, ciudad o anfitrión..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#00B4D8]"
            />
          </div>

          <div>
            <label htmlFor="fleet-status-select" className="sr-only">
              Filtrar por estado operativo
            </label>
            <select
              id="fleet-status-select"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as 'Todos' | FleetOperationalStatus
                )
              }
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
            >
              {FLEET_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st === 'Todos' ? 'Todos los estados' : st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg overflow-x-auto">
          {FLEET_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                    : 'text-[#64748B] hover:text-[#0F1E36]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fleet Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {filteredVehicles.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[#0F1E36]">
              No hay vehículos que coincidan con tu búsqueda
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategoryFilter('Todos');
                setStatusFilter('Todos');
              }}
              className="mt-3 min-h-[38px] px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC]"
            >
              Ver toda la flota
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                  <th className="py-3 px-3 whitespace-nowrap">Vehículo</th>
                  <th className="py-3 px-3 whitespace-nowrap">Placa y destino</th>
                  <th className="py-3 px-3 whitespace-nowrap">Anfitrión</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">
                    Tarifa / día
                  </th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">
                    Viajes
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Documentos</th>
                  <th className="py-3 px-3 whitespace-nowrap">Estado</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {filteredVehicles.map((vehicle) => (
                  <tr
                    key={vehicle.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-3 px-3 max-w-[215px]">
                      <div className="flex items-center gap-2.5">
                        <div className="relative w-12 h-9 rounded-md overflow-hidden bg-[#F1F5F9] shrink-0">
                          {vehicle.imageUrl ? (
                            <Image
                              src={vehicle.imageUrl}
                              alt={vehicle.title}
                              fill
                              unoptimized
                              sizes="48px"
                              referrerPolicy="no-referrer"
                              className="object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px] text-[#94A3B8]">
                              —
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F1E36] truncate text-[13px]">
                            {vehicle.title}
                          </p>
                          <p className="text-xs text-[#64748B] tabular-nums truncate">
                            {vehicle.year} · {vehicle.category}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <p className="font-mono text-xs font-semibold text-[#2B4C7E]">
                        {vehicle.plateNumber}
                      </p>
                      <p className="text-xs text-[#64748B] inline-flex items-center gap-1 max-w-[140px] truncate">
                        <span className="truncate">{vehicle.city}</span>
                        {vehicle.airportDelivery && (
                          <Plane
                            className="w-3 h-3 text-[#0086A8] shrink-0"
                            aria-label="Entrega en aeropuerto"
                          />
                        )}
                      </p>
                    </td>
                    <td className="py-3 px-3 max-w-[150px]">
                      <p className="text-xs font-medium text-[#0F1E36] truncate">
                        {vehicle.hostName}
                      </p>
                      <p className="text-xs text-[#64748B] truncate">
                        {vehicle.insuranceProvider}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums">
                      <p className="text-[13px] font-semibold text-[#0F1E36]">
                        {formatCurrencyUsd(vehicle.dailyRate)}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        Dep. {formatCurrencyUsd(vehicle.depositAmount)}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                      <p className="text-xs font-semibold text-[#0F1E36] inline-flex items-center justify-end gap-1">
                        <Star
                          className="w-3 h-3 text-[#0F1E36] fill-[#0F1E36]"
                          aria-hidden="true"
                        />
                        {vehicle.rating.toFixed(2)}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {vehicle.tripsCount} viajes
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <DecisionStatusLabel status={vehicle.documentStatus} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <FleetStatusLabel status={vehicle.operationalStatus} />
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openVehicleDetail(vehicle)}
                        aria-label={`Administrar vehículo ${vehicle.title}`}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-white transition-colors"
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Vehicle Edit Slide-Over */}
      {selectedVehicle && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Editar vehículo ${selectedVehicle.title}`}
        >
          <div
            className="fixed inset-0 bg-[#0F1E36]/40 backdrop-blur-[1px]"
            onClick={() => setSelectedVehicleId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-[#E2E8F0] flex flex-col">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <p className="font-mono text-xs font-semibold text-[#2B4C7E]">
                  Placa {selectedVehicle.plateNumber}
                </p>
                <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                  {selectedVehicle.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVehicleId(null)}
                aria-label="Cerrar panel de vehículo"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div className="relative w-full h-44 rounded-xl overflow-hidden bg-[#F1F5F9]">
                {selectedVehicle.imageUrl ? (
                  <Image
                    src={selectedVehicle.imageUrl}
                    alt={selectedVehicle.title}
                    fill
                    unoptimized
                    sizes="400px"
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-[#94A3B8]">
                    Sin fotos cargadas
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pb-4 border-b border-[#E2E8F0]">
                <div>
                  <p className="text-[#64748B]">Anfitrión</p>
                  <p className="font-semibold text-[#0F1E36] mt-0.5">
                    {selectedVehicle.hostName}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Ciudad</p>
                  <p className="font-semibold text-[#0F1E36] mt-0.5">
                    {selectedVehicle.city}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Póliza / Protección</p>
                  <p className="font-medium text-[#0F1E36] mt-0.5">
                    {selectedVehicle.insuranceProvider}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Ingreso mensual est.</p>
                  <p className="font-mono font-semibold text-[#0F1E36] mt-0.5 tabular-nums">
                    {formatCurrencyUsd(selectedVehicle.monthlyRevenueUsd)}
                  </p>
                </div>
              </div>

              {/* Operational status control */}
              <div>
                <span className="block text-xs font-semibold text-[#0F1E36] mb-2">
                  Estado operativo en el catálogo
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      'Activo',
                      'En revisión',
                      'Mantenimiento',
                      'Pausado',
                    ] as FleetOperationalStatus[]
                  ).map((st) => {
                    const active = selectedVehicle.operationalStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          onUpdateVehicleStatus(selectedVehicle.id, st)
                        }
                        className={`min-h-[38px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors text-left ${
                          active
                            ? 'border-[#0F1E36] bg-[#0F1E36] text-white'
                            : 'border-[#CBD5E1] bg-white text-[#0F1E36] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Daily rate editor */}
              <div className="pt-4 border-t border-[#E2E8F0] space-y-2">
                <label
                  htmlFor="edit-daily-rate"
                  className="block text-xs font-semibold text-[#0F1E36]"
                >
                  Tarifa diaria (USD)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="edit-daily-rate"
                    type="number"
                    min={20}
                    max={600}
                    value={rateDraft}
                    onChange={(e) => setRateDraft(e.target.value)}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm font-mono tabular-nums text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveRate}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Guardar tarifa
                  </button>
                </div>
                {rateFeedback && (
                  <p className="text-xs text-[#2B4C7E] font-medium">
                    {rateFeedback}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Vehicle Slide-Over */}
      {openAddDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Registrar nuevo vehículo en flota"
        >
          <div
            className="fixed inset-0 bg-[#0F1E36]/40 backdrop-blur-[1px]"
            onClick={onCloseAddDrawer}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSubmitNewVehicle}
            className="relative z-10 w-full max-w-lg bg-white h-full border-l border-[#E2E8F0] flex flex-col"
            noValidate
          >
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                  Registrar vehículo en flota
                </h2>
                <p className="text-xs text-[#64748B]">
                  Alta directa de vehículo verificado en el catálogo RUEDALO.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseAddDrawer}
                aria-label="Cerrar formulario de vehículo"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="veh-brand"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Marca
                  </label>
                  <input
                    id="veh-brand"
                    type="text"
                    value={form.brand}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, brand: e.target.value }))
                    }
                    placeholder="Ej. Toyota"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.brand && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.brand}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="veh-model"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Modelo
                  </label>
                  <input
                    id="veh-model"
                    type="text"
                    value={form.model}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, model: e.target.value }))
                    }
                    placeholder="Ej. Fortuner SW4"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.model && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.model}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="veh-year"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Año
                  </label>
                  <input
                    id="veh-year"
                    type="number"
                    value={form.year}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, year: e.target.value }))
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm font-mono tabular-nums text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.year && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.year}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="veh-plate"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Placa
                  </label>
                  <input
                    id="veh-plate"
                    type="text"
                    value={form.plateNumber}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        plateNumber: e.target.value,
                      }))
                    }
                    placeholder="AH410KT"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm font-mono uppercase text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.plateNumber && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.plateNumber}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="veh-category"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Categoría
                  </label>
                  <select
                    id="veh-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        category: e.target
                          .value as AdminVehicleFormInput['category'],
                      }))
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  >
                    {FLEET_CATEGORIES.filter((c) => c !== 'Todos').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="veh-city"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Ciudad operativa
                  </label>
                  <select
                    id="veh-city"
                    value={form.city}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, city: e.target.value }))
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  >
                    {POPULAR_CITIES.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="veh-host"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Propietario / Anfitrión
                  </label>
                  <input
                    id="veh-host"
                    type="text"
                    value={form.hostName}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, hostName: e.target.value }))
                    }
                    placeholder="Nombre y apellido"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.hostName && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.hostName}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="veh-rate"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Tarifa diaria (USD)
                  </label>
                  <input
                    id="veh-rate"
                    type="number"
                    value={form.dailyRate}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        dailyRate: e.target.value,
                      }))
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm font-mono tabular-nums text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.dailyRate && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.dailyRate}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="veh-deposit"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Depósito garantía (USD)
                  </label>
                  <input
                    id="veh-deposit"
                    type="number"
                    value={form.depositAmount}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        depositAmount: e.target.value,
                      }))
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm font-mono tabular-nums text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.depositAmount && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.depositAmount}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="veh-insurance"
                  className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                >
                  Aseguradora o cobertura
                </label>
                <input
                  id="veh-insurance"
                  type="text"
                  value={form.insuranceProvider}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      insuranceProvider: e.target.value,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                />
                {formErrors.insuranceProvider && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {formErrors.insuranceProvider}
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[#0F1E36] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={form.airportDelivery}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      airportDelivery: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-[#0F1E36]"
                />
                <span>Habilitar entrega directa en aeropuerto</span>
              </label>
            </div>

            <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onCloseAddDrawer}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold transition-colors"
              >
                Guardar vehículo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
