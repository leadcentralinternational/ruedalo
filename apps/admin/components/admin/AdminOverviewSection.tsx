'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import {
  formatCurrencyUsd,
  type AdminBooking,
  type AdminSectionId,
  type CityMetric,
  type DashboardKpis,
  type KycReviewItem,
} from '@/lib/admin-logic';
import { BookingStatusLabel, DecisionStatusLabel } from './AdminStatusText';

interface RevenuePoint {
  label: string;
  gmvUsd: number;
  platformRevenueUsd: number;
  bookingsCount: number;
}

function buildRealRevenueSeries(
  bookings: AdminBooking[],
  period: '7d' | '30d' | '6m'
): RevenuePoint[] {
  const valid = bookings.filter((b) => b.status !== 'Cancelada');
  const now = new Date();
  if (period === '6m') {
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const points: RevenuePoint[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const matched = valid.filter((b) => b.createdAt.startsWith(ym));
      points.push({
        label: months[d.getMonth()],
        gmvUsd: matched.reduce((acc, b) => acc + b.tripTotal, 0),
        platformRevenueUsd: matched.reduce((acc, b) => acc + b.platformRevenue, 0),
        bookingsCount: matched.length,
      });
    }
    return points;
  }

  const days = period === '7d' ? 7 : 6;
  const stepDays = period === '7d' ? 1 : 5;
  const points: RevenuePoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const end = new Date(now);
    end.setDate(now.getDate() - i * stepDays);
    const start = new Date(end);
    start.setDate(end.getDate() - (stepDays - 1));
    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);
    const matched = valid.filter((b) => b.createdAt >= startIso && b.createdAt <= endIso);
    points.push({
      label: `${end.getDate()}/${end.getMonth() + 1}`,
      gmvUsd: matched.reduce((acc, b) => acc + b.tripTotal, 0),
      platformRevenueUsd: matched.reduce((acc, b) => acc + b.platformRevenue, 0),
      bookingsCount: matched.length,
    });
  }
  return points;
}

interface AdminOverviewSectionProps {
  kpis: DashboardKpis;
  cityMetrics: CityMetric[];
  bookings: AdminBooking[];
  verifications: KycReviewItem[];
  onNavigate: (section: AdminSectionId) => void;
  onQuickApproveKyc: (itemId: string) => void;
  onInspectKyc: (itemId: string) => void;
  onInspectBooking: (bookingId: string) => void;
}

export default function AdminOverviewSection({
  kpis,
  cityMetrics,
  bookings,
  verifications,
  onNavigate,
  onQuickApproveKyc,
  onInspectKyc,
  onInspectBooking,
}: AdminOverviewSectionProps) {
  const [period, setPeriod] = useState<'7d' | '30d' | '6m'>('6m');
  const series = useMemo(() => buildRealRevenueSeries(bookings, period), [bookings, period]);
  const [selectedBarIndex, setSelectedBarIndex] = useState<number>(5);

  const safeIndex = Math.min(selectedBarIndex, Math.max(0, series.length - 1));
  const activePoint = series[safeIndex] ?? series[0];
  const maxGmv = Math.max(...series.map((p) => p.gmvUsd), 1);

  const pendingQueue = verifications
    .filter((v) => v.status === 'en_revision' || v.status === 'pendiente')
    .slice(0, 4);

  const recentBookings = bookings.slice(0, 5);

  const handlePeriodChange = (next: '7d' | '30d' | '6m') => {
    setPeriod(next);
    setSelectedBarIndex(next === '7d' ? 6 : 5);
  };

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
            Resumen operativo
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Métricas en vivo de reservas, ocupación de flota, custodia financiera y aprobaciones pendientes.
          </p>
        </div>
        {kpis.incidentsCount > 0 && (
          <button
            type="button"
            onClick={() => onNavigate('reservas')}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#B91C1C] hover:underline self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {kpis.incidentsCount} incidencia abierta requiere seguimiento
            </span>
          </button>
        )}
      </div>

      {/* 4-column KPI strip */}
      <section
        aria-label="Indicadores principales"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">
              Volumen bruto (GMV)
            </span>
            <span className="text-[11px] font-medium text-[#64748B] tabular-nums">
              En vivo
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-[#0F1E36] tabular-nums">
            {formatCurrencyUsd(kpis.totalGmvUsd)}
          </p>
          <p className="mt-2 text-xs text-[#64748B] tabular-nums">
            Ingreso neto RUEDALO:{' '}
            <span className="font-semibold text-[#0F1E36]">
              {formatCurrencyUsd(kpis.platformRevenueUsd)}
            </span>
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">
              Reservas activas
            </span>
            <span className="text-xs font-medium text-[#2B4C7E] tabular-nums">
              {kpis.occupancyPercent}% ocupación
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-[#0F1E36] tabular-nums">
            {kpis.activeBookingsCount}
          </p>
          <p className="mt-2 text-xs text-[#64748B] tabular-nums">
            {kpis.activeFleetCount} de {kpis.totalFleetCount} vehículos activos ·{' '}
            {kpis.completedBookingsCount} completadas
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">
              Verificaciones pendientes
            </span>
            <button
              type="button"
              onClick={() => onNavigate('verificaciones')}
              className="text-xs font-medium text-[#0086A8] hover:text-[#0F1E36] transition-colors whitespace-nowrap"
            >
              Revisar cola
            </button>
          </div>
          <p
            data-testid="kpi-pending-kyc"
            className="mt-3 font-display text-3xl font-bold text-[#0F1E36] tabular-nums"
          >
            {kpis.pendingVerificationsCount}
          </p>
          <p className="mt-2 text-xs text-[#64748B]">
            Identidad, licencias y registros INTT
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">
              Depósitos en custodia
            </span>
            <button
              type="button"
              onClick={() => onNavigate('finanzas')}
              className="text-xs font-medium text-[#0086A8] hover:text-[#0F1E36] transition-colors whitespace-nowrap"
            >
              Ver finanzas
            </button>
          </div>
          <p
            data-testid="kpi-escrow-usd"
            className="mt-3 font-display text-3xl font-bold text-[#0F1E36] tabular-nums"
          >
            {formatCurrencyUsd(kpis.escrowHeldUsd)}
          </p>
          <p className="mt-2 text-xs text-[#64748B] tabular-nums">
            Por liquidar a anfitriones:{' '}
            <span className="font-semibold text-[#0F1E36]">
              {formatCurrencyUsd(kpis.pendingPayoutsUsd)}
            </span>
          </p>
        </div>
      </section>

      {/* Main Analytics Row: Revenue chart + City distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Revenue & Bookings interactive bar chart */}
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1E36]">
                Evolución de volumen y comisión RUEDALO
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Selecciona una barra para inspeccionar el desglose del período
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Período del gráfico"
              className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg self-start sm:self-auto"
            >
              {(
                [
                  { id: '7d', label: '7 días' },
                  { id: '30d', label: '30 días' },
                  { id: '6m', label: '6 meses' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={period === opt.id}
                  onClick={() => handlePeriodChange(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    period === opt.id
                      ? 'bg-white text-[#0F1E36] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F1E36]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Active bar summary strip */}
          <div className="mt-5 pb-4 border-b border-[#E2E8F0] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <span className="font-semibold text-[#0F1E36]">
              Período: {activePoint.label}
            </span>
            <span className="text-[#64748B] tabular-nums">
              GMV:{' '}
              <strong className="text-[#0F1E36] font-mono">
                {formatCurrencyUsd(activePoint.gmvUsd)}
              </strong>
            </span>
            <span className="text-[#64748B] tabular-nums">
              Ingreso RUEDALO:{' '}
              <strong className="text-[#0086A8] font-mono">
                {formatCurrencyUsd(activePoint.platformRevenueUsd)}
              </strong>
            </span>
            <span className="text-[#64748B] tabular-nums">
              Reservas:{' '}
              <strong className="text-[#0F1E36] font-mono">
                {activePoint.bookingsCount}
              </strong>
            </span>
          </div>

          {/* Chart columns with subtle horizontal reference lines */}
          <div className="mt-6 relative h-52 flex items-end gap-2 sm:gap-4 pl-10">
            {/* Reference gridlines */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bottom-6 flex flex-col justify-between"
            >
              {[1, 0.5, 0].map((ratio) => (
                <div
                  key={ratio}
                  className="flex items-center gap-2 w-full"
                >
                  <span className="w-9 text-right font-mono text-[10px] text-[#94A3B8] tabular-nums shrink-0">
                    {ratio === 0
                      ? '$0'
                      : maxGmv < 1000
                        ? `$${Math.round(maxGmv * ratio)}`
                        : `$${Math.round((maxGmv * ratio) / 1000)}k`}
                  </span>
                  <div className="flex-1 border-t border-dashed border-[#E2E8F0]" />
                </div>
              ))}
            </div>

            {series.map((point, idx) => {
              const gmvHeightPct = Math.max(
                14,
                Math.round((point.gmvUsd / maxGmv) * 100)
              );
              const revHeightPct = Math.max(
                8,
                Math.round((point.platformRevenueUsd / maxGmv) * 100)
              );
              const isSelected = idx === safeIndex;

              return (
                <button
                  key={point.label}
                  type="button"
                  onClick={() => setSelectedBarIndex(idx)}
                  onMouseEnter={() => setSelectedBarIndex(idx)}
                  aria-label={`${point.label}: GMV ${formatCurrencyUsd(point.gmvUsd)}, ingreso ${formatCurrencyUsd(point.platformRevenueUsd)}`}
                  className="relative z-10 flex-1 h-full flex flex-col justify-end items-center gap-2 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B4D8] rounded"
                >
                  <div className="w-full max-w-[52px] flex-1 flex items-end justify-center gap-1 pb-0.5">
                    <div
                      style={{ height: `${gmvHeightPct}%` }}
                      className={`w-1/2 rounded-t-md transition-colors ${
                        isSelected
                          ? 'bg-[#0F1E36]'
                          : 'bg-[#CBD5E1] group-hover:bg-[#2B4C7E]'
                      }`}
                    />
                    <div
                      style={{ height: `${revHeightPct}%` }}
                      className={`w-1/2 rounded-t-md transition-colors ${
                        isSelected
                          ? 'bg-[#00B4D8]'
                          : 'bg-[#94A3B8]/60 group-hover:bg-[#00B4D8]/80'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-xs tabular-nums ${
                      isSelected
                        ? 'font-semibold text-[#0F1E36]'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {point.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Minimal legend */}
          <div className="mt-5 pt-3 border-t border-[#E2E8F0] flex items-center gap-5 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-xs bg-[#0F1E36]"
                aria-hidden="true"
              />
              Volumen bruto (GMV)
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-xs bg-[#00B4D8]"
                aria-hidden="true"
              />
              Ingreso neto RUEDALO
            </span>
          </div>
        </div>

        {/* City operations breakdown */}
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F1E36]">
              Operación por ciudad
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Distribución de volumen y vehículos activos
            </p>

            <div className="mt-5 space-y-4">
              {cityMetrics.map((city) => (
                <div key={city.city} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-[#0F1E36] truncate">
                      {city.city}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#0F1E36] tabular-nums shrink-0">
                      {formatCurrencyUsd(city.gmvUsd)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(6, city.sharePercent)}%` }}
                      className="h-full rounded-full bg-[#2B4C7E]"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#64748B] tabular-nums">
                    <span>
                      {city.vehiclesCount}{' '}
                      {city.vehiclesCount === 1 ? 'carro' : 'carros'} ·{' '}
                      {city.bookingsCount}{' '}
                      {city.bookingsCount === 1 ? 'reserva' : 'reservas'}
                    </span>
                    <span>{city.sharePercent}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => onNavigate('flota')}
              className="text-xs font-semibold text-[#2B4C7E] hover:text-[#0F1E36] inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Administrar flota por destino</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Operational Row: Pending KYC + Recent Bookings */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Pending approvals queue */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1E36]">
                Cola de aprobaciones pendientes
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Expedientes KYC y registros vehiculares esperando decisión
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('verificaciones')}
              className="text-xs font-semibold text-[#0086A8] hover:text-[#0F1E36] whitespace-nowrap shrink-0"
            >
              Ver todos
            </button>
          </div>

          {pendingQueue.length === 0 ? (
            <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
              <p className="text-sm font-medium text-[#0F1E36]">
                Sin expedientes pendientes
              </p>
              <p className="mt-1 text-xs text-[#64748B] max-w-sm">
                Todas las solicitudes de identidad y documentos de flota han sido revisadas.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2E8F0] flex-1">
              {pendingQueue.map((item) => (
                <li
                  key={item.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <span className="font-medium text-[#2B4C7E]">
                        {item.kind === 'identidad'
                          ? 'Nivel 1 · Identidad'
                          : item.kind === 'conduccion'
                            ? 'Nivel 2 · Conducción'
                            : 'Vehículo INTT'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.city}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{item.documentCode}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#0F1E36] truncate">
                      {item.applicantName}
                    </p>
                    <p className="text-xs text-[#64748B] truncate">
                      {item.subjectTitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspectKyc(item.id)}
                      aria-label={`Revisar expediente de ${item.applicantName}`}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Revisar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickApproveKyc(item.id)}
                      aria-label={`Aprobar expediente de ${item.applicantName}`}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Aprobar</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent bookings activity */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl flex flex-col">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1E36]">
                Reservas recientes
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Últimos viajes registrados en la plataforma
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reservas')}
              className="text-xs font-semibold text-[#0086A8] hover:text-[#0F1E36] whitespace-nowrap shrink-0"
            >
              Ver todas
            </button>
          </div>

          <ul className="divide-y divide-[#E2E8F0] flex-1">
            {recentBookings.map((booking) => (
              <li key={booking.id}>
                <button
                  type="button"
                  onClick={() => onInspectBooking(booking.id)}
                  className="w-full px-6 py-3.5 text-left hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#2B4C7E] tabular-nums">
                        {booking.code}
                      </span>
                      <span className="text-xs text-[#64748B]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-[#64748B] truncate">
                        {booking.city}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-[#0F1E36] truncate">
                      {booking.vehicleTitle}
                    </p>
                    <p className="text-xs text-[#64748B] truncate">
                      {booking.driverName} · {booking.paymentMethod}
                    </p>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <p className="font-mono text-sm font-semibold text-[#0F1E36] tabular-nums">
                      {formatCurrencyUsd(booking.tripTotal)}
                    </p>
                    <BookingStatusLabel status={booking.status} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Recently resolved KYC audit note (subtle footer strip when items are verified) */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#64748B]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-medium text-[#0F1E36]">
            Estado de cumplimiento
          </span>
          <DecisionStatusLabel status="verificado" />
          <span className="tabular-nums">
            {verifications.filter((v) => v.status === 'verificado').length}{' '}
            expedientes aprobados
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {verifications.filter((v) => v.status === 'rechazado').length}{' '}
            con observaciones
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('configuracion')}
          className="text-xs font-medium text-[#2B4C7E] hover:text-[#0F1E36] self-start sm:self-auto whitespace-nowrap"
        >
          Ajustar reglas de verificación
        </button>
      </div>
    </div>
  );
}
