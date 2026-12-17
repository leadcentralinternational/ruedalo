'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ShieldAlert,
  RotateCcw,
  Plus,
  Trash2,
  FileText,
  XCircle,
  Copy,
  Check,
  Wallet,
  Power,
  Pencil,
} from 'lucide-react';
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
  enabledPayments?: string[];
  onMarkPayoutSettled: (bookingId: string, reference: string) => void;
  onUpdateDepositStatus: (
    bookingId: string,
    status: AdminBooking['depositStatus']
  ) => void;
}

const DEFAULT_ENABLED_PAYMENTS = ['Tarjeta', 'Zelle', 'Binance Pay', 'Pago Móvil'];

function getDefaultFieldsForMethod(methodName: string): { label: string; value: string }[] {
  const key = methodName.trim().toLowerCase();
  if (key.includes('zelle')) {
    return [
      { label: 'Correo / Teléfono Zelle', value: '' },
      { label: 'Titular', value: '' },
    ];
  }
  if (key.includes('móvil') || key.includes('movil')) {
    return [
      { label: 'Banco', value: '' },
      { label: 'Teléfono', value: '' },
      { label: 'Cédula / RIF', value: '' },
    ];
  }
  if (key.includes('binance')) {
    return [
      { label: 'Correo / Pay ID', value: '' },
      { label: 'Titular', value: '' },
    ];
  }
  return [
    { label: 'Nro de cuenta', value: '' },
    { label: 'Titular', value: '' },
  ];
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

interface HostPayoutMethodJson {
  payment_method_id?: string;
  method_name?: string;
  fields?: { label: string; value: string }[];
  updated_at?: string;
}

interface DbPayoutOrder {
  id: string;
  booking_id: string;
  booking_code: string;
  booking_status: string;
  payout_type: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  method: string;
  amount_usd: number;
  trip_total_usd: number;
  reference_code: string | null;
  created_at: string;
  processed_at: string | null;
  vehicle_title: string;
  vehicle_plate: string;
  host_id: string;
  host_name: string;
  host_phone: string | null;
  host_payout_method: HostPayoutMethodJson | null;
}

export default function AdminFinanceSection({
  bookings,
  kpis,
  hostSharePercent,
  enabledPayments,
  onMarkPayoutSettled,
  onUpdateDepositStatus,
}: AdminFinanceSectionProps) {
  const allowedMethods = useMemo(
    () =>
      enabledPayments && enabledPayments.length > 0
        ? enabledPayments
        : DEFAULT_ENABLED_PAYMENTS,
    [enabledPayments]
  );

  const [activeTab, setActiveTab] = useState<'pagos' | 'metodos' | 'liquidaciones' | 'depositos'>(
    'pagos'
  );
  const [pendingPayments, setPendingPayments] = useState<DbPaymentRow[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<DbPaymentMethod[]>([]);
  const [payoutOrders, setPayoutOrders] = useState<DbPayoutOrder[]>([]);
  const [payoutRefs, setPayoutRefs] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newMethodName, setNewMethodName] = useState<string>(() => allowedMethods[0] ?? '');
  const [newMethodFields, setNewMethodFields] = useState<{ label: string; value: string }[]>(() =>
    getDefaultFieldsForMethod(allowedMethods[0] ?? '')
  );
  const [methodNotice, setMethodNotice] = useState<string | null>(null);

  const selectMethodForForm = (methodName: string, existingList: DbPaymentMethod[] = paymentMethods) => {
    setNewMethodName(methodName);
    setMethodNotice(null);
    const existing = existingList.find(
      (m) => m.name.trim().toLowerCase() === methodName.trim().toLowerCase()
    );
    if (existing && existing.fields_json.length > 0) {
      setNewMethodFields(existing.fields_json.map((f) => ({ label: f.label, value: f.value })));
    } else {
      setNewMethodFields(getDefaultFieldsForMethod(methodName));
    }
  };

  useEffect(() => {
    if (allowedMethods.length === 0) return;
    if (!allowedMethods.includes(newMethodName)) {
      selectMethodForForm(allowedMethods[0], paymentMethods);
    }
  }, [allowedMethods]);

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

    fetch('/api/admin/payouts')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ok?: boolean; items?: DbPayoutOrder[] } | null) => {
        if (d?.ok && d.items) setPayoutOrders(d.items);
      })
      .catch(() => {});
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleToggleMethodActive = async (method: DbPaymentMethod) => {
    await fetch('/api/admin/payment-methods', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: method.id, is_active: !method.is_active }),
    });
    loadFinanceData();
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
    if (!newMethodName) {
      setMethodNotice('Selecciona un método habilitado de la lista.');
      return;
    }
    const res = await fetch('/api/admin/payment-methods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newMethodName,
        fields: newMethodFields,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string; updated?: boolean };
    if (!data.ok) {
      setMethodNotice(data.error ?? 'Error al guardar método de pago.');
      return;
    }
    setMethodNotice(
      data.updated
        ? `Datos de "${newMethodName}" actualizados y vinculados con la pasarela.`
        : `Datos de "${newMethodName}" guardados y vinculados con la pasarela.`
    );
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
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                activeTab === 'liquidaciones'
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <span>Liquidaciones a anfitriones</span>
              {payoutOrders.filter((p) => p.status === 'pending' || p.status === 'processing')
                .length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold tabular-nums">
                  {
                    payoutOrders.filter(
                      (p) => p.status === 'pending' || p.status === 'processing'
                    ).length
                  }
                </span>
              )}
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
              <div>
                <h3 className="text-sm font-bold text-[#0F1E36]">
                  Configurar datos de método habilitado
                </h3>
                <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                  Selecciona de la lista plegable uno de los métodos habilitados en{' '}
                  <strong className="text-[#0F1E36]">Configuración</strong> para vincular sus datos
                  receptores directamente con el selector y modal de la pasarela de pago.
                </p>
              </div>
              <div>
                <label
                  htmlFor="finance-method-select"
                  className="block text-xs font-medium text-[#0F1E36]"
                >
                  Método de pago habilitado (desde Configuración)
                </label>
                <select
                  id="finance-method-select"
                  required
                  value={newMethodName}
                  onChange={(e) => selectMethodForForm(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F1E36] focus:outline-none focus:border-[#2B4C7E]"
                >
                  {allowedMethods.map((methodOption) => {
                    const alreadyConfigured = paymentMethods.some(
                      (m) => m.name.trim().toLowerCase() === methodOption.trim().toLowerCase()
                    );
                    return (
                      <option key={methodOption} value={methodOption}>
                        {methodOption}
                        {alreadyConfigured ? ' (ya configurado — editar datos)' : ''}
                      </option>
                    );
                  })}
                </select>
                <p className="mt-1 text-[11px] text-[#64748B]">
                  Para agregar o quitar opciones de esta lista, habilítalas en{' '}
                  <strong>Configuración → Métodos de pago habilitados</strong>.
                </p>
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
                {paymentMethods.some(
                  (m) => m.name.trim().toLowerCase() === newMethodName.trim().toLowerCase()
                )
                  ? `Actualizar datos de ${newMethodName}`
                  : `Guardar datos de ${newMethodName}`}
              </button>
            </form>

            <div className="lg:col-span-6 space-y-3">
              <h3 className="text-sm font-bold text-[#0F1E36]">
                Métodos configurados ({paymentMethods.filter((m) => m.is_active).length} activos /{' '}
                {paymentMethods.length} total)
              </h3>
              {paymentMethods.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  Aún no hay datos bancarios cargados. Selecciona un método a la izquierda y guarda
                  los datos para que aparezcan en el modal de la pasarela.
                </p>
              ) : (
                <div className="space-y-3">
                  {paymentMethods.map((m) => {
                    const isEnabledInConfig = allowedMethods.some(
                      (a) => a.trim().toLowerCase() === m.name.trim().toLowerCase()
                    );
                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-4 flex items-start justify-between gap-3 ${
                          m.is_active && isEnabledInConfig
                            ? 'border-[#E2E8F0] bg-white'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] opacity-75'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-[#0F1E36]">{m.name}</p>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                m.is_active
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {m.is_active ? 'Activo' : 'Inactivo'}
                            </span>
                            {!isEnabledInConfig && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                Deshabilitado en Configuración
                              </span>
                            )}
                          </div>
                          {m.fields_json.map((f, i) => (
                            <p key={i} className="text-xs text-[#64748B] break-all">
                              <span className="font-semibold text-[#0F1E36]">{f.label}:</span>{' '}
                              {f.value}
                            </p>
                          ))}
                        </div>
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {isEnabledInConfig && (
                            <button
                              type="button"
                              onClick={() => selectMethodForForm(m.name)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[11px] font-semibold text-[#0F1E36]"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              <span>Editar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleToggleMethodActive(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[11px] font-semibold text-[#0F1E36]"
                          >
                            <Power className="w-3 h-3" aria-hidden="true" />
                            <span>{m.is_active ? 'Desactivar' : 'Activar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteMethod(m.id)}
                            className="text-xs text-[#B91C1C] hover:underline"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'liquidaciones' ? (
          <div className="p-5 space-y-6">
            {/* Automatic Host Payout Orders generated when a contract finishes */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0F1E36] flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[#0086A8]" aria-hidden="true" />
                    <span>Órdenes de pago a anfitriones ({payoutOrders.length})</span>
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Se crean automáticamente en estado <strong>Pendiente</strong> al finalizar cada
                    viaje/contrato con el monto neto correspondiente al anfitrión ({hostSharePercent}
                    %).
                  </p>
                </div>
              </div>

              {payoutOrders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                  Aún no hay órdenes de pago generadas. Cuando un contrato pase a estado{' '}
                  <strong>Completado</strong> (devolución aceptada por el anfitrión), aparecerá
                  aquí automáticamente en estado pendiente.
                </div>
              ) : (
                <div className="space-y-3">
                  {payoutOrders.map((order) => {
                    const isPending =
                      order.status === 'pending' || order.status === 'processing';
                    const defaultRef =
                      payoutRefs[order.id] ?? `LIQ-${order.booking_code.slice(-4)}`;
                    const payoutMethod = order.host_payout_method;
                    return (
                      <div
                        key={order.id}
                        className={`rounded-xl border p-4 space-y-3 ${
                          isPending
                            ? 'border-amber-300 bg-amber-50/35'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#2B4C7E]">
                                {order.booking_code}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  isPending
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {isPending ? 'Pendiente de pago' : 'Liquidado'}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-[#0F1E36]">
                              {order.host_name}{' '}
                              <span className="text-xs font-normal text-[#64748B]">
                                · {order.vehicle_title} ({order.vehicle_plate})
                              </span>
                            </p>
                            {order.host_phone && (
                              <p className="text-xs text-[#64748B] font-mono">
                                Teléfono: {order.host_phone}
                              </p>
                            )}
                          </div>

                          <div className="text-right tabular-nums">
                            <p className="text-[11px] text-[#64748B]">Monto a pagar al anfitrión</p>
                            <p className="font-display text-xl font-bold text-[#0F1E36]">
                              {formatCurrencyUsd(order.amount_usd)}
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              Viaje total: {formatCurrencyUsd(order.trip_total_usd)}
                            </p>
                          </div>
                        </div>

                        {/* Host saved payout account details */}
                        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 space-y-2">
                          {payoutMethod?.method_name && (payoutMethod.fields?.length ?? 0) > 0 ? (
                            <>
                              <p className="text-xs font-semibold text-[#0F1E36]">
                                Cuenta de cobro del anfitrión: {payoutMethod.method_name}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {payoutMethod.fields!.map((field, idx) => {
                                  const key = `${order.id}-${idx}`;
                                  const copied = copiedKey === key;
                                  return (
                                    <div
                                      key={key}
                                      className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <span className="block text-[10px] text-[#64748B]">
                                          {field.label}
                                        </span>
                                        <span className="font-semibold text-[#0F1E36] break-all">
                                          {field.value}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyText(key, field.value)}
                                        className="px-2 py-1 rounded bg-white border border-[#CBD5E1] hover:border-[#0F1E36] text-[11px] font-semibold text-[#0F1E36] inline-flex items-center gap-1 shrink-0"
                                      >
                                        {copied ? (
                                          <>
                                            <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                                            <span>Copiado</span>
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="w-3 h-3" aria-hidden="true" />
                                            <span>Copiar</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </>
                          ) : (
                            <p className="text-xs text-amber-800">
                              <strong>Atención:</strong> El anfitrión aún no ha cargado su método de
                              cobro en <em>Mi Perfil → Datos de cuenta</em>.
                            </p>
                          )}
                        </div>

                        {/* Action bar */}
                        {isPending ? (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2 pt-1">
                            <input
                              type="text"
                              value={defaultRef}
                              onChange={(e) =>
                                setPayoutRefs((prev) => ({
                                  ...prev,
                                  [order.id]: e.target.value,
                                }))
                              }
                              placeholder="Nro. referencia de transferencia"
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-xs text-[#0F1E36] sm:w-60"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onMarkPayoutSettled(order.booking_id, defaultRef);
                                window.setTimeout(loadFinanceData, 600);
                              }}
                              aria-label={`Marcar liquidación de ${order.booking_code} como pagada`}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Confirmar pago liquidado</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                            <span>Método utilizado: {order.method}</span>
                            <span className="font-mono font-semibold text-[#0F1E36]">
                              Ref: {order.reference_code ?? '—'}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Historical bookings payout overview table */}
            {activeBookings.length > 0 && (
              <div className="space-y-2 pt-4 border-t border-[#E2E8F0]">
                <h4 className="text-xs font-semibold text-[#64748B] uppercase tracking-wide">
                  Resumen de reservas activas y contratos
                </h4>
                <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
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
                                onClick={() => {
                                  onMarkPayoutSettled(
                                    booking.id,
                                    `LIQ-2026-${booking.code.slice(-4)}`
                                  );
                                  window.setTimeout(loadFinanceData, 600);
                                }}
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
              </div>
            )}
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
