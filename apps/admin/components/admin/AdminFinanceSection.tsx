'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, ShieldAlert, RotateCcw, Plus, Trash2, FileText, XCircle } from 'lucide-react';
import {
  computePaymentMethodMetrics,
  formatCurrencyUsd,
  serializeBookingsToCsv,
  type AdminBooking,
  type DashboardKpis,
} from '@/lib/admin-logic';
import { DepositStatusLabel, PayoutStatusLabel } from './AdminStatusText';

interface AdminFinanceSectionProps {
  bookings: AdminBooking[];
  kpis: DashboardKpis;
  hostSharePercent: number;
  onMarkPayoutSettled: (bookingId: string, reference: string) => void;
  onUpdateDepositStatus: (
    bookingId: string,
    status: AdminBooking['depositStatus']
  ) => void;
}

interface DbPaymentRow {
  id: string;
  booking_id: string;
  booking_code: string;
  payer_name: string;
  method: string;
  amount_usd: number;
  reference_code: string | null;
  paid_at_date: string | null;
  receipt_storage_path: string | null;
  status: string;
  created_at: string;
}

interface DbPaymentMethod {
  id: string;
  name: string;
  is_active: boolean;
  fields_json: { label: string; value: string }[];
}

export default function AdminFinanceSection({
  bookings,
  kpis,
  hostSharePercent,
  onMarkPayoutSettled,
  onUpdateDepositStatus,
}: AdminFinanceSectionProps) {
  const [activeTab, setActiveTab] = useState<'pagos' | 'metodos' | 'liquidaciones' | 'depositos'>(
    'pagos'
  );
  const [pendingPayments, setPendingPayments] = useState<DbPaymentRow[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<DbPaymentMethod[]>([]);
  const [newMethodName, setNewMethodName] = useState('');
  const [newMethodFields, setNewMethodFields] = useState<{ label: string; value: string }[]>([
    { label: 'Nro de cuenta', value: '' },
    { label: 'Titular', value: '' },
  ]);
  const [methodNotice, setMethodNotice] = useState<string | null>(null);

  const loadFinanceData = () => {
    fetch('/api/admin/payments')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ok?: boolean; items?: DbPaymentRow[] } | null) => {
        if (d?.ok && d.items) setPendingPayments(d.items);
      })
      .catch(() => {});

    fetch('/api/admin/payment-methods')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ok?: boolean; items?: DbPaymentMethod[] } | null) => {
        if (d?.ok && d.items) setPaymentMethods(d.items);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadFinanceData();
  }, [bookings]);

  const handleOpenReceipt = async (path: string) => {
    const res = await fetch('/api/storage/signed-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket: 'payment-receipts', path }),
    });
    const data = (await res.json()) as { ok?: boolean; signedUrl?: string };
    if (data.ok && data.signedUrl) {
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleReviewPayment = async (paymentId: string, decision: 'verified' | 'rejected') => {
    await fetch('/api/admin/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentId,
        decision,
        rejectionReason: decision === 'rejected' ? 'Comprobante no verificado por finanzas.' : undefined,
      }),
    });
    loadFinanceData();
  };

  const handleCreateMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setMethodNotice(null);
    const res = await fetch('/api/admin/payment-methods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newMethodName,
        fields: newMethodFields,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!data.ok) {
      setMethodNotice(data.error ?? 'Error al guardar método de pago.');
      return;
    }
    setNewMethodName('');
    setNewMethodFields([
      { label: 'Nro de cuenta', value: '' },
      { label: 'Titular', value: '' },
    ]);
    setMethodNotice('Método de pago guardado y activo para el cliente.');
    loadFinanceData();
  };

  const handleDeleteMethod = async (id: string) => {
    await fetch(`/api/admin/payment-methods?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    loadFinanceData();
  };

  const paymentMetrics = useMemo(
    () => computePaymentMethodMetrics(bookings),
    [bookings]
  );

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'Cancelada'),
    [bookings]
  );

  const settledTotalUsd = useMemo(
    () =>
      activeBookings
        .filter((b) => b.payoutStatus === 'Liquidado')
        .reduce((sum, b) => sum + b.hostPayoutAmount, 0),
    [activeBookings]
  );

  const handleExportReport = () => {
    const csv = serializeBookingsToCsv(activeBookings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ruedalo-finanzas-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
            Finanzas y custodia
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Liquidación del {hostSharePercent}% a propietarios, ingresos por comisión y liberación de depósitos reembolsables.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportReport}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC] inline-flex items-center gap-2 transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
          <span>Exportar reporte CSV</span>
        </button>
      </div>

      {/* 3-card financial summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B]">
            Ingreso neto RUEDALO
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-[#0F1E36] tabular-nums">
            {formatCurrencyUsd(kpis.platformRevenueUsd)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            Sobre GMV total de {formatCurrencyUsd(kpis.totalGmvUsd)}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B]">
            Por liquidar a anfitriones ({hostSharePercent}%)
          </p>
          <p
            data-testid="finance-pending-payouts"
            className="mt-2 font-display text-3xl font-bold text-[#0F1E36] tabular-nums"
          >
            {formatCurrencyUsd(kpis.pendingPayoutsUsd)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            Ya liquidado: {formatCurrencyUsd(settledTotalUsd)}
          </p>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B]">
            Garantías en custodia activa
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-[#0F1E36] tabular-nums">
            {formatCurrencyUsd(kpis.escrowHeldUsd)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Reembolsables al cerrar inspección de devolución
          </p>
        </div>
      </div>

      {/* Payment methods breakdown */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6">
        <h2 className="font-display text-base font-bold text-[#0F1E36]">
          Volumen por método de pago
        </h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {paymentMetrics.map((pm) => (
            <div key={pm.method} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium text-[#0F1E36]">{pm.method}</span>
                <span className="font-mono text-xs font-semibold text-[#0F1E36] tabular-nums">
                  {formatCurrencyUsd(pm.amountUsd)}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                <div
                  style={{ width: `${Math.max(4, pm.sharePercent)}%` }}
                  className="h-full rounded-full bg-[#00B4D8]"
                />
              </div>
              <p className="text-xs text-[#64748B] tabular-nums">
                {pm.count} transacciones · {pm.sharePercent}%
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs: Host Payouts vs Security Deposits Escrow */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('pagos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'pagos'
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Validación de pagos ({pendingPayments.filter((p) => p.status === 'under_review' || p.status === 'pending').length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('metodos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'metodos'
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Métodos de pago ({paymentMethods.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('liquidaciones')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'liquidaciones'
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Liquidaciones a anfitriones
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('depositos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'depositos'
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Custodia de depósitos
            </button>
          </div>
        </div>

        {activeTab === 'pagos' ? (
          <div className="p-5 space-y-4">
            {pendingPayments.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#64748B]">
                No hay pagos reportados aún.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                      <th className="py-2.5 px-3">Contrato / Reserva</th>
                      <th className="py-2.5 px-3">Cliente</th>
                      <th className="py-2.5 px-3">Método / Referencia</th>
                      <th className="py-2.5 px-3">Monto</th>
                      <th className="py-2.5 px-3">Comprobante</th>
                      <th className="py-2.5 px-3">Estado</th>
                      <th className="py-2.5 px-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {pendingPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-3 font-mono text-xs font-semibold text-[#0F1E36]">
                          {p.booking_code}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#0F1E36]">{p.payer_name}</td>
                        <td className="py-3 px-3 text-xs text-[#64748B]">
                          <div className="font-semibold text-[#0F1E36]">{p.method}</div>
                          <div>Ref: {p.reference_code ?? '—'} · {p.paid_at_date ?? '—'}</div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs font-bold text-[#0F1E36]">
                          ${p.amount_usd}
                        </td>
                        <td className="py-3 px-3">
                          {p.receipt_storage_path ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenReceipt(p.receipt_storage_path!)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B4C7E] hover:underline"
                            >
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Ver (60s)</span>
                            </button>
                          ) : (
                            <span className="text-xs text-[#94A3B8]">Sin archivo</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold">
                          {p.status === 'verified' ? (
                            <span className="text-[#0086A8]">Pagado</span>
                          ) : p.status === 'rejected' ? (
                            <span className="text-[#B91C1C]">Rechazado</span>
                          ) : (
                            <span className="text-[#B45309]">Pendiente de validación</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {(p.status === 'under_review' || p.status === 'pending') && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleReviewPayment(p.id, 'verified')}
                                className="px-2.5 py-1 rounded-md bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Validar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewPayment(p.id, 'rejected')}
                                className="px-2.5 py-1 rounded-md border border-[#CBD5E1] hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Rechazar</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : activeTab === 'metodos' ? (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleCreateMethod} className="lg:col-span-6 space-y-4">
              <h3 className="text-sm font-bold text-[#0F1E36]">
                Crear método de pago configurable
              </h3>
              <div>
                <label className="block text-xs font-medium text-[#0F1E36]">
                  Nombre del método (ej. Zelle, Pago Móvil, Binance)
                </label>
                <input
                  type="text"
                  required
                  value={newMethodName}
                  onChange={(e) => setNewMethodName(e.target.value)}
                  placeholder="Ej. Zelle"
                  className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F1E36]"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#64748B]">
                    Campos visibles para el cliente
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setNewMethodFields((prev) => [...prev, { label: '', value: '' }])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F1F5F9] hover:bg-[#E2E8F0] text-xs font-semibold text-[#0F1E36]"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Agregar campo</span>
                  </button>
                </div>

                {newMethodFields.map((field, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      required
                      value={field.label}
                      onChange={(e) =>
                        setNewMethodFields((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, label: e.target.value } : f))
                        )
                      }
                      placeholder="Título (ej. Correo)"
                      className="sm:col-span-5 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F1E36]"
                    />
                    <input
                      type="text"
                      required
                      value={field.value}
                      onChange={(e) =>
                        setNewMethodFields((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, value: e.target.value } : f))
                        )
                      }
                      placeholder="Contenido (ej. pagos@ruedalo.com)"
                      className="sm:col-span-6 rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F1E36]"
                    />
                    {newMethodFields.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewMethodFields((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Eliminar campo"
                        className="sm:col-span-1 text-[#94A3B8] hover:text-[#B91C1C] flex justify-center"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {methodNotice && (
                <p className="text-xs text-[#0086A8] font-medium">{methodNotice}</p>
              )}

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold"
              >
                Guardar método de pago
              </button>
            </form>

            <div className="lg:col-span-6 space-y-3">
              <h3 className="text-sm font-bold text-[#0F1E36]">
                Métodos activos ({paymentMethods.length})
              </h3>
              {paymentMethods.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  Aún no hay métodos creados. Crea uno a la izquierda.
                </p>
              ) : (
                <div className="space-y-3">
                  {paymentMethods.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-[#E2E8F0] p-4 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-[#0F1E36]">{m.name}</p>
                        {m.fields_json.map((f, i) => (
                          <p key={i} className="text-xs text-[#64748B]">
                            <span className="font-semibold text-[#0F1E36]">{f.label}:</span>{' '}
                            {f.value}
                          </p>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMethod(m.id)}
                        className="text-xs text-[#B91C1C] hover:underline"
                      >
                        Eliminar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'liquidaciones' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                  <th className="py-3 px-4 whitespace-nowrap">Reserva</th>
                  <th className="py-3 px-4 whitespace-nowrap">Anfitrión</th>
                  <th className="py-3 px-4 whitespace-nowrap">Vehículo</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Monto viaje
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Pago anfitrión
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Estado</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {activeBookings.map((booking) => (
                  <tr
                    key={booking.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#2B4C7E] whitespace-nowrap">
                      {booking.code}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap font-medium text-[#0F1E36]">
                      {booking.hostName}
                    </td>
                    <td className="py-3.5 px-4 min-w-[180px]">
                      <p className="text-xs font-medium text-[#0F1E36] truncate max-w-[200px]">
                        {booking.vehicleTitle}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {booking.paymentMethod}
                        {booking.payoutReference
                          ? ` · Ref ${booking.payoutReference}`
                          : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                      {formatCurrencyUsd(booking.tripTotal)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm font-semibold text-[#0F1E36] tabular-nums whitespace-nowrap">
                      {formatCurrencyUsd(booking.hostPayoutAmount)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <PayoutStatusLabel status={booking.payoutStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {booking.payoutStatus === 'Pendiente' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onMarkPayoutSettled(
                              booking.id,
                              `LIQ-2026-${booking.code.slice(-4)}`
                            )
                          }
                          aria-label={`Marcar liquidación de ${booking.code} como pagada`}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Marcar liquidado</span>
                        </button>
                      ) : (
                        <span className="text-xs text-[#64748B] font-mono">
                          {booking.payoutReference ?? '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                  <th className="py-3 px-4 whitespace-nowrap">Reserva</th>
                  <th className="py-3 px-4 whitespace-nowrap">Conductor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Vehículo</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Depósito
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Custodia</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {bookings.map((booking) => (
                  <tr
                    key={booking.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#2B4C7E] whitespace-nowrap">
                      {booking.code}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap font-medium text-[#0F1E36]">
                      {booking.driverName}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#64748B] whitespace-nowrap">
                      {booking.vehicleTitle}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm font-semibold text-[#0F1E36] tabular-nums whitespace-nowrap">
                      {formatCurrencyUsd(booking.refundableDeposit)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <DepositStatusLabel status={booking.depositStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {booking.depositStatus !== 'Reembolsado' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDepositStatus(booking.id, 'Reembolsado')
                            }
                            aria-label={`Liberar reembolso de garantía para ${booking.code}`}
                            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Liberar</span>
                          </button>
                        )}
                        {booking.depositStatus === 'En custodia' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDepositStatus(booking.id, 'Retenido')
                            }
                            aria-label={`Retener garantía de ${booking.code}`}
                            className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Retener</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
