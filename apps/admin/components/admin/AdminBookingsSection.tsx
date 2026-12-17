'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Search,
  Download,
  X,
  CheckCircle2,
  AlertTriangle,
  Play,
  Ban,
} from 'lucide-react';
import {
  buildAdminBookingRecord,
  filterAdminBookings,
  formatCurrencyUsd,
  serializeBookingsToCsv,
  type AdminBooking,
  type AdminBookingStatus,
  type AdminVehicle,
  type PlatformSettings,
} from '@/lib/admin-logic';
import {
  calculateTripDays,
  calculateTripPricing,
  generateBookingCode,
  getDefaultTripDates,
  PROTECTION_PLANS,
  validateBookingForm,
  type PaymentMethod,
  type ProtectionPlanId,
} from '@/lib/rental-logic';
import { POPULAR_CITIES } from '@/lib/catalog';
import {
  BookingStatusLabel,
  DepositStatusLabel,
  PayoutStatusLabel,
} from './AdminStatusText';

interface AdminBookingsSectionProps {
  bookings: AdminBooking[];
  vehicles: AdminVehicle[];
  settings: PlatformSettings;
  selectedBookingId: string | null;
  onSelectBookingId: (id: string | null) => void;
  onUpdateBookingAction: (
    bookingId: string,
    action: 'start' | 'complete_release' | 'flag_incident' | 'cancel',
    note?: string
  ) => void;
  onCreateBooking: (record: AdminBooking) => void;
  openCreateModal: boolean;
  onCloseCreateModal: () => void;
}

const STATUS_FILTERS: ('Todas' | AdminBookingStatus)[] = [
  'Todas',
  'Confirmada',
  'En curso',
  'Completada',
  'Incidencia',
  'Cancelada',
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'Zelle',
  'Tarjeta',
  'Binance Pay',
  'Pago Móvil',
];

export default function AdminBookingsSection({
  bookings,
  vehicles,
  settings,
  selectedBookingId,
  onSelectBookingId,
  onUpdateBookingAction,
  onCreateBooking,
  openCreateModal,
  onCloseCreateModal,
}: AdminBookingsSectionProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todas' | AdminBookingStatus>(
    'Todas'
  );
  const [cityFilter, setCityFilter] = useState('Todas');
  const [incidentDraft, setIncidentDraft] = useState('');
  const [incidentError, setIncidentError] = useState<string | null>(null);
  const [showIncidentBox, setShowIncidentBox] = useState(false);

  // Manual booking form state
  const defaultDates = useMemo(() => getDefaultTripDates(), []);
  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.operationalStatus === 'Activo'),
    [vehicles]
  );
  const [formVehicleId, setFormVehicleId] = useState(
    activeVehicles[0]?.id ?? vehicles[0]?.id ?? ''
  );
  const [driverName, setDriverName] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverLicense, setDriverLicense] = useState('');
  const [startDate, setStartDate] = useState(defaultDates.startDate);
  const [endDate, setEndDate] = useState(defaultDates.endDate);
  const [protectionPlan, setProtectionPlan] =
    useState<ProtectionPlanId>('estandar');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Zelle');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const filteredBookings = useMemo(
    () =>
      filterAdminBookings(bookings, {
        query,
        status: statusFilter,
        city: cityFilter,
      }),
    [bookings, query, statusFilter, cityFilter]
  );

  const selectedBooking = useMemo(
    () => bookings.find((b) => b.id === selectedBookingId) ?? null,
    [bookings, selectedBookingId]
  );

  const chosenVehicle =
    vehicles.find((v) => v.id === formVehicleId) ??
    activeVehicles[0] ??
    vehicles[0];

  const previewDays = Math.max(1, calculateTripDays(startDate, endDate));
  const previewPricing = chosenVehicle
    ? calculateTripPricing({
        dailyRate: chosenVehicle.dailyRate,
        days: previewDays,
        protectionPlan,
        depositAmount: chosenVehicle.depositAmount,
      })
    : null;

  const handleExportCsv = () => {
    const csv = serializeBookingsToCsv(filteredBookings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ruedalo-reservas-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmIncident = () => {
    if (!selectedBooking) return;
    if (incidentDraft.trim().length < 8) {
      setIncidentError(
        'Describe brevemente la incidencia (mínimo 8 caracteres).'
      );
      return;
    }
    onUpdateBookingAction(selectedBooking.id, 'flag_incident', incidentDraft);
    setIncidentDraft('');
    setIncidentError(null);
    setShowIncidentBox(false);
  };

  const handleSubmitManualBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosenVehicle) return;

    const errors = validateBookingForm({
      driverName,
      driverEmail,
      driverPhone,
      driverLicense,
      startDate,
      endDate,
    });

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    const days = calculateTripDays(startDate, endDate);
    const created = buildAdminBookingRecord({
      vehicle: chosenVehicle,
      driverName,
      driverEmail,
      driverPhone,
      driverLicense,
      startDate,
      endDate,
      days,
      protectionPlan,
      paymentMethod,
      hostSharePercent: settings.hostSharePercent,
      code: generateBookingCode(),
    });

    onCreateBooking(created);
    setDriverName('');
    setDriverEmail('');
    setDriverPhone('');
    setDriverLicense('');
    setFormErrors({});
    onCloseCreateModal();
    onSelectBookingId(created.id);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
            Reservas y viajes
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Control operativo de entregas, depósitos reembolsables en custodia y resolución de incidencias.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-3.5 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="bookings-search" className="sr-only">
              Buscar reservas por código, conductor, vehículo o ciudad
            </label>
            <Search
              className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="bookings-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por código RN, conductor, anfitrión o vehículo..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#00B4D8]"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="bookings-city-filter" className="sr-only">
              Filtrar por ciudad
            </label>
            <select
              id="bookings-city-filter"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
            >
              <option value="Todas">Todas las ciudades</option>
              {POPULAR_CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Segmented status filter */}
        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg overflow-x-auto">
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status;
            const count =
              status === 'Todas'
                ? bookings.length
                : bookings.filter((b) => b.status === status).length;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                    : 'text-[#64748B] hover:text-[#0F1E36]'
                }`}
              >
                {status} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Data table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {filteredBookings.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[#0F1E36]">
              No se encontraron reservas con estos filtros
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Ajusta el criterio de búsqueda o limpia los filtros activos para ver todo el listado.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setStatusFilter('Todas');
                setCityFilter('Todas');
              }}
              className="mt-4 min-h-[38px] px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC]"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                  <th className="py-3 px-3 whitespace-nowrap">Código</th>
                  <th className="py-3 px-3 whitespace-nowrap">Vehículo y ciudad</th>
                  <th className="py-3 px-3 whitespace-nowrap">Conductor</th>
                  <th className="py-3 px-3 whitespace-nowrap">Fechas</th>
                  <th className="py-3 px-3 whitespace-nowrap">Pago</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Total</th>
                  <th className="py-3 px-3 whitespace-nowrap">Estado</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {filteredBookings.map((booking) => (
                  <tr
                    key={booking.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-3 px-3 font-mono text-xs font-semibold text-[#2B4C7E] whitespace-nowrap tabular-nums">
                      {booking.code}
                    </td>
                    <td className="py-3 px-3 max-w-[200px]">
                      <p className="font-medium text-[#0F1E36] truncate">
                        {booking.vehicleTitle}
                      </p>
                      <p className="text-xs text-[#64748B] truncate">
                        {booking.city} · {booking.hostName}
                      </p>
                    </td>
                    <td className="py-3 px-3 max-w-[155px]">
                      <p className="text-[#0F1E36] font-medium truncate">
                        {booking.driverName}
                      </p>
                      <p className="text-xs text-[#64748B] font-mono tabular-nums">
                        {booking.driverLicense}
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                      <p className="text-xs font-medium text-[#0F1E36]">
                        {booking.startDate.slice(5)} → {booking.endDate.slice(5)}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {booking.days} {booking.days === 1 ? 'día' : 'días'}
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <p className="text-xs font-medium text-[#0F1E36]">
                        {booking.paymentMethod}
                      </p>
                      <DepositStatusLabel status={booking.depositStatus} />
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums">
                      <p className="text-sm font-semibold text-[#0F1E36]">
                        {formatCurrencyUsd(booking.tripTotal)}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        Dep. {formatCurrencyUsd(booking.refundableDeposit)}
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <BookingStatusLabel status={booking.status} />
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectBookingId(booking.id);
                          setShowIncidentBox(false);
                          setIncidentError(null);
                        }}
                        aria-label={`Ver detalle de reserva ${booking.code}`}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-white transition-colors whitespace-nowrap"
                      >
                        Gestionar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Booking Detail Slide-Over Drawer */}
      {selectedBooking && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Detalle de reserva ${selectedBooking.code}`}
        >
          <div
            className="fixed inset-0 bg-[#0F1E36]/40 backdrop-blur-[1px]"
            onClick={() => onSelectBookingId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg bg-white h-full border-l border-[#E2E8F0] flex flex-col">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-semibold text-[#2B4C7E]">
                  {selectedBooking.code}
                </p>
                <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                  Gestión de reserva
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectBookingId(null)}
                aria-label="Cerrar panel de reserva"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F1E36]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* Vehicle preview */}
              <div className="flex items-center gap-4 pb-5 border-b border-[#E2E8F0]">
                <div className="relative w-24 h-16 rounded-lg overflow-hidden bg-[#F1F5F9] shrink-0">
                  {selectedBooking.vehicleImage ? (
                    <Image
                      src={selectedBooking.vehicleImage}
                      alt={selectedBooking.vehicleTitle}
                      fill
                      unoptimized
                      sizes="96px"
                      referrerPolicy="no-referrer"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[10px] text-[#94A3B8]">
                      Sin foto
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <BookingStatusLabel status={selectedBooking.status} />
                  <h3 className="mt-1 font-display text-base font-bold text-[#0F1E36] truncate">
                    {selectedBooking.vehicleTitle}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {selectedBooking.city} · Anfitrión: {selectedBooking.hostName}
                  </p>
                </div>
              </div>

              {/* Incident note if present */}
              {selectedBooking.incidentNote && (
                <div className="p-4 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] text-xs text-[#991B1B] space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Incidencia registrada</span>
                  </p>
                  <p>{selectedBooking.incidentNote}</p>
                </div>
              )}

              {/* Driver & trip info */}
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-[#64748B]">Conductor</p>
                  <p className="mt-0.5 font-semibold text-[#0F1E36]">
                    {selectedBooking.driverName}
                  </p>
                  <p className="text-[#64748B]">{selectedBooking.driverEmail}</p>
                </div>
                <div>
                  <p className="text-[#64748B]">Teléfono y licencia</p>
                  <p className="mt-0.5 font-mono text-[#0F1E36] tabular-nums">
                    {selectedBooking.driverPhone}
                  </p>
                  <p className="font-mono text-[#64748B] tabular-nums">
                    Lic. {selectedBooking.driverLicense}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Período del viaje</p>
                  <p className="mt-0.5 font-medium text-[#0F1E36] tabular-nums">
                    {selectedBooking.startDate} al {selectedBooking.endDate} (
                    {selectedBooking.days} días)
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Protección y método</p>
                  <p className="mt-0.5 font-medium text-[#0F1E36]">
                    Plan {PROTECTION_PLANS[selectedBooking.protectionPlan].label}{' '}
                    · {selectedBooking.paymentMethod}
                  </p>
                </div>
              </div>

              {/* Financial breakdown */}
              <div className="pt-4 border-t border-[#E2E8F0] space-y-2.5 text-sm">
                <h4 className="text-xs font-semibold text-[#64748B]">
                  Desglose financiero y custodia
                </h4>
                <div className="flex justify-between text-xs">
                  <span className="text-[#64748B]">
                    Tarifa base ({selectedBooking.days} días × $
                    {selectedBooking.dailyRate})
                  </span>
                  <span className="font-mono tabular-nums text-[#0F1E36]">
                    {formatCurrencyUsd(selectedBooking.baseSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#64748B]">Plan de protección</span>
                  <span className="font-mono tabular-nums text-[#0F1E36]">
                    {formatCurrencyUsd(selectedBooking.protectionTotal)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#64748B]">Tarifa de servicio</span>
                  <span className="font-mono tabular-nums text-[#0F1E36]">
                    {formatCurrencyUsd(selectedBooking.serviceFee)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E2E8F0] flex justify-between font-semibold">
                  <span className="text-[#0F1E36]">Total del viaje</span>
                  <span className="font-mono tabular-nums text-[#0F1E36]">
                    {formatCurrencyUsd(selectedBooking.tripTotal)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#64748B]">
                    Pago al anfitrión (
                    <PayoutStatusLabel status={selectedBooking.payoutStatus} />)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#15803D]">
                    {formatCurrencyUsd(selectedBooking.hostPayoutAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#64748B]">Ingreso neto RUEDALO</span>
                  <span className="font-mono tabular-nums font-semibold text-[#0086A8]">
                    {formatCurrencyUsd(selectedBooking.platformRevenue)}
                  </span>
                </div>
                <div className="flex justify-between text-xs pt-2 border-t border-[#E2E8F0]">
                  <span className="text-[#64748B]">
                    Depósito de garantía (
                    <DepositStatusLabel status={selectedBooking.depositStatus} />)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#0F1E36]">
                    {formatCurrencyUsd(selectedBooking.refundableDeposit)}
                  </span>
                </div>
              </div>

              {/* Incident reporting inline form */}
              {showIncidentBox && (
                <div className="pt-4 border-t border-[#E2E8F0] space-y-2.5">
                  <label
                    htmlFor="incident-note"
                    className="block text-xs font-semibold text-[#0F1E36]"
                  >
                    Motivo de incidencia y retención de depósito
                  </label>
                  <textarea
                    id="incident-note"
                    rows={3}
                    value={incidentDraft}
                    onChange={(e) => {
                      setIncidentDraft(e.target.value);
                      if (incidentError) setIncidentError(null);
                    }}
                    placeholder="Ej. Daño menor en parachoques trasero reportado en inspección de devolución..."
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {incidentError && (
                    <p className="text-xs text-[#B91C1C]">{incidentError}</p>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmIncident}
                      className="min-h-[38px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold transition-colors"
                    >
                      Confirmar incidencia y retener depósito
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowIncidentBox(false)}
                      className="min-h-[38px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#64748B] hover:text-[#0F1E36]"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Operational action footer */}
            <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center gap-2">
              {selectedBooking.status === 'Confirmada' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBookingAction(selectedBooking.id, 'start')
                  }
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Marcar en curso</span>
                </button>
              )}

              {(selectedBooking.status === 'Confirmada' ||
                selectedBooking.status === 'En curso' ||
                selectedBooking.status === 'Incidencia') && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBookingAction(selectedBooking.id, 'complete_release')
                  }
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Completar y liberar depósito</span>
                </button>
              )}

              {(selectedBooking.status === 'En curso' ||
                selectedBooking.status === 'Confirmada') && (
                <button
                  type="button"
                  onClick={() => setShowIncidentBox(true)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Incidencia</span>
                </button>
              )}

              {selectedBooking.status === 'Confirmada' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBookingAction(selectedBooking.id, 'cancel')
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[#475569] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancelar</span>
                </button>
              )}

              {(selectedBooking.status === 'Completada' ||
                selectedBooking.status === 'Cancelada') && (
                <div className="w-full flex items-center justify-between gap-3">
                  <span className="text-xs text-[#64748B]">
                    Reserva {selectedBooking.status.toLowerCase()} · Garantía:{' '}
                    <strong className="text-[#0F1E36]">
                      {selectedBooking.depositStatus}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectBookingId(null)}
                    className="min-h-[38px] px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-xs font-medium text-[#0F1E36]"
                  >
                    Cerrar
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Manual Booking Drawer */}
      {openCreateModal && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Registrar reserva manual"
        >
          <div
            className="fixed inset-0 bg-[#0F1E36]/40 backdrop-blur-[1px]"
            onClick={onCloseCreateModal}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSubmitManualBooking}
            className="relative z-10 w-full max-w-lg bg-white h-full border-l border-[#E2E8F0] flex flex-col"
            noValidate
          >
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                  Nueva reserva manual
                </h2>
                <p className="text-xs text-[#64748B]">
                  Registra un alquiler corporativo o asistido por operaciones.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseCreateModal}
                aria-label="Cerrar formulario de reserva"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div>
                <label
                  htmlFor="manual-vehicle"
                  className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                >
                  Vehículo disponible
                </label>
                <select
                  id="manual-vehicle"
                  value={formVehicleId}
                  onChange={(e) => setFormVehicleId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] bg-white focus:outline-none focus:border-[#00B4D8]"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title} ({v.city} · ${v.dailyRate}/día)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="manual-start"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Retiro
                  </label>
                  <input
                    id="manual-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] tabular-nums focus:outline-none focus:border-[#00B4D8]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-end"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Devolución
                  </label>
                  <input
                    id="manual-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] tabular-nums focus:outline-none focus:border-[#00B4D8]"
                  />
                </div>
              </div>
              {formErrors.dates && (
                <p className="text-xs text-[#B91C1C]">{formErrors.dates}</p>
              )}

              <div>
                <label
                  htmlFor="manual-driver-name"
                  className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                >
                  Nombre completo del conductor
                </label>
                <input
                  id="manual-driver-name"
                  type="text"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="Ej. Ricardo González"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                />
                {formErrors.driverName && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {formErrors.driverName}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="manual-driver-email"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Correo electrónico
                  </label>
                  <input
                    id="manual-driver-email"
                    type="email"
                    value={driverEmail}
                    onChange={(e) => setDriverEmail(e.target.value)}
                    placeholder="conductor@empresa.com"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.driverEmail && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.driverEmail}
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="manual-driver-phone"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Teléfono
                  </label>
                  <input
                    id="manual-driver-phone"
                    type="tel"
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="+58 412 555 0190"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.driverPhone && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.driverPhone}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="manual-license"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Licencia / Documento
                  </label>
                  <input
                    id="manual-license"
                    type="text"
                    value={driverLicense}
                    onChange={(e) => setDriverLicense(e.target.value)}
                    placeholder="V-21456789"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  />
                  {formErrors.driverLicense && (
                    <p className="mt-1 text-xs text-[#B91C1C]">
                      {formErrors.driverLicense}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="manual-payment"
                    className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                  >
                    Método de pago
                  </label>
                  <select
                    id="manual-payment"
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#0F1E36] mb-1.5">
                  Plan de protección
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(PROTECTION_PLANS) as ProtectionPlanId[]).map(
                    (planKey) => {
                      const plan = PROTECTION_PLANS[planKey];
                      const active = protectionPlan === planKey;
                      return (
                        <button
                          key={planKey}
                          type="button"
                          onClick={() => setProtectionPlan(planKey)}
                          className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                            active
                              ? 'border-[#00B4D8] bg-[#F0F9FF] text-[#0F1E36]'
                              : 'border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#CBD5E1]'
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#0F1E36]">
                            {plan.label}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums">
                            {plan.dailyRate === 0
                              ? 'Incluida'
                              : `+$${plan.dailyRate}/d`}
                          </p>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {previewPricing && (
                <div className="pt-4 border-t border-[#E2E8F0] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#64748B]">
                    <span>Total del viaje ({previewPricing.days} días)</span>
                    <span className="font-mono font-semibold text-[#0F1E36] tabular-nums">
                      {formatCurrencyUsd(previewPricing.tripTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#64748B]">
                    <span>Depósito reembolsable en custodia</span>
                    <span className="font-mono text-[#0F1E36] tabular-nums">
                      {formatCurrencyUsd(previewPricing.refundableDeposit)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold text-sm pt-1.5 border-t border-[#E2E8F0] text-[#0F1E36]">
                    <span>Total a cobrar ahora</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrencyUsd(previewPricing.totalDueNow)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onCloseCreateModal}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold transition-colors"
              >
                Confirmar reserva
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
