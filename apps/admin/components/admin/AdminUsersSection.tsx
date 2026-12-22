'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  UserCheck,
  Ban,
  CheckCircle2,
  Eye,
  ArrowLeft,
  RefreshCw,
  Wallet,
  Copy,
  Check,
  ShieldCheck,
  Car,
  Calendar,
  FileText,
  CreditCard,
  Clock,
} from 'lucide-react';
import { formatCurrencyUsd, type AdminUserRecord } from '@/lib/admin-logic';
import type { UserRole } from '@/lib/admin-logic';
import { DecisionStatusLabel } from './AdminStatusText';

interface AdminUsersSectionProps {
  users: AdminUserRecord[];
  onToggleSuspension: (userId: string) => void;
  onUpdateRole: (userId: string, role: UserRole) => void;
}

interface HostPayoutMethodJson {
  payment_method_id?: string;
  method_name?: string;
  fields?: { label: string; value: string }[];
  updated_at?: string;
}

interface UserDetailPayload {
  profile: {
    id: string;
    firstName: string;
    lastName: string;
    fullName: string;
    email: string;
    emailConfirmedAt: string | null;
    lastSignInAt: string | null;
    authProvider: string;
    phone: string;
    city: string;
    birthDate: string | null;
    role: UserRole;
    nationalIdType: string | null;
    nationalIdNumber: string | null;
    nationalIdExpiresAt: string | null;
    driverLicenseNumber: string | null;
    driverLicenseGrade: string | null;
    driverLicenseExpiresAt: string | null;
    medicalCertNumber?: string | null;
    medicalCertExpiresAt: string | null;
    identityStatus?: string;
    identityRejectionReason?: string | null;
    drivingStatus?: string;
    drivingRejectionReason?: string | null;
    kycStatus: string;
    kycRejectionReason: string | null;
    isSuspended: boolean;
    outstandingDebtUsd: number;
    payoutMethod: HostPayoutMethodJson | null;
    createdAt: string;
    updatedAt: string;
  };
  summary: {
    totalTrips: number;
    completedTrips: number;
    tripsAsHost: number;
    tripsAsGuest: number;
    vehiclesTotal: number;
    vehiclesActive: number;
    payoutsReceivedUsd: number;
    payoutsReceivedCount: number;
    payoutsPendingUsd: number;
    payoutsPendingCount: number;
    paymentsVerifiedUsd: number;
    paymentsUnderReviewUsd: number;
    paymentsMadeCount: number;
  };
  kycDocuments: {
    id: string;
    docType: string;
    stage?: 'nivel_1' | 'nivel_2';
    label: string;
    status: string;
    expiresAt: string | null;
    reviewerNote: string | null;
    metadata?: {
      capture_source?: string;
      captured_at_local?: string;
      timezone?: string;
      camera_label?: string;
    } | null;
    storagePath: string;
    fileName: string;
    createdAt: string;
    reviewedAt: string | null;
  }[];
  vehicles: {
    id: string;
    title: string;
    year: number;
    plate: string;
    city: string;
    dailyRateUsd: number;
    status: string;
    kyvRejectionReason: string | null;
    coverUrl: string;
    photosCount: number;
    createdAt: string;
  }[];
  trips: {
    id: string;
    bookingCode: string;
    roleInTrip: 'anfitrion' | 'conductor';
    vehicleTitle: string;
    vehiclePlate: string;
    counterpartName: string;
    startDate: string;
    endDate: string;
    daysCount: number;
    status: string;
    tripTotalUsd: number;
    securityDepositUsd: number;
    totalPayableUsd: number;
    hostNetPayoutUsd: number;
    createdAt: string;
  }[];
  payouts: {
    id: string;
    bookingId: string;
    bookingCode: string;
    payoutType: string;
    status: string;
    method: string;
    amountUsd: number;
    referenceCode: string | null;
    createdAt: string;
    processedAt: string | null;
  }[];
  paymentsMade: {
    id: string;
    bookingId: string;
    bookingCode: string;
    method: string;
    amountUsd: number;
    referenceCode: string | null;
    paidAtDate: string | null;
    receiptStoragePath: string | null;
    status: string;
    createdAt: string;
  }[];
}

const ROLE_LABELS: Record<UserRole, string> = {
  conductor: 'Conductor',
  anfitrion: 'Anfitrión',
  ambos: 'Anfitrión y conductor',
};

const VEHICLE_STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  approved: {
    label: 'Activo',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  pending_review: {
    label: 'En revisión',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  price_pending_host: {
    label: 'Pendiente aceptar tarifa',
    cls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  paused: {
    label: 'Pausado',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  rejected: {
    label: 'Rechazado',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
  suspended: {
    label: 'Suspendido',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
};

const BOOKING_STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  payment_under_review: {
    label: 'Pago en validación',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  pending_payment: {
    label: 'Pendiente de pago',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  confirmed: {
    label: 'Confirmada',
    cls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  in_progress: {
    label: 'En curso',
    cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  completed: {
    label: 'Completada',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  closed: {
    label: 'Cerrada',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  disputed: {
    label: 'En incidencia',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
  cancelled: {
    label: 'Cancelada',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  rejected: {
    label: 'Rechazada',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
};

export default function AdminUsersSection({
  users,
  onToggleSuspension,
  onUpdateRole,
}: AdminUsersSectionProps) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'todos' | UserRole>('todos');
  const [accountFilter, setAccountFilter] = useState<
    'todas' | 'Activa' | 'Suspendida'
  >('todas');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [financeTab, setFinanceTab] = useState<'pendientes' | 'recibidos' | 'emitidos'>(
    'pendientes'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'todos' && u.role !== roleFilter) return false;
      if (accountFilter !== 'todas' && u.accountStatus !== accountFilter) {
        return false;
      }
      if (q.length > 0) {
        const hay = [u.fullName, u.email, u.city, u.phone]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, query, roleFilter, accountFilter]);

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) ?? null,
    [users, selectedUserId]
  );

  const loadUserDetail = useCallback(async (userId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        ok?: boolean;
        detail?: UserDetailPayload;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.detail) {
        throw new Error(data.error ?? 'No se pudo cargar el resumen del usuario.');
      }
      setDetail(data.detail);
      if (data.detail.summary.payoutsPendingCount > 0) {
        setFinanceTab('pendientes');
      } else if (data.detail.summary.payoutsReceivedCount > 0) {
        setFinanceTab('recibidos');
      } else {
        setFinanceTab('emitidos');
      }
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Error al consultar el perfil completo.'
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedUserId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    void loadUserDetail(selectedUserId);
  }, [selectedUserId, loadUserDetail]);

  const handleOpenSignedFile = async (bucket: string, path: string) => {
    const res = await fetch('/api/storage/signed-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket, path }),
    });
    const data = (await res.json()) as { ok?: boolean; signedUrl?: string };
    if (data.ok && data.signedUrl) {
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  // Dedicated 360° User Summary View
  if (selectedUserId) {
    const liveRole = selectedUser?.role ?? detail?.profile.role ?? 'ambos';
    const liveAccountStatus =
      selectedUser?.accountStatus ??
      (detail?.profile.isSuspended ? 'Suspendida' : 'Activa');
    const pendingPayouts = (detail?.payouts ?? []).filter(
      (p) => p.status === 'pending' || p.status === 'processing'
    );
    const receivedPayouts = (detail?.payouts ?? []).filter(
      (p) => p.status === 'completed'
    );

    return (
      <div className="space-y-6">
        {/* Top breadcrumb bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedUserId(null)}
            className="min-h-[38px] px-3.5 py-2 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-xs font-semibold text-[#0F1E36] inline-flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Volver al listado de usuarios</span>
          </button>

          <button
            type="button"
            onClick={() => void loadUserDetail(selectedUserId)}
            disabled={detailLoading}
            className="min-h-[38px] px-3.5 py-2 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-60 text-xs font-semibold text-[#0F1E36] inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${detailLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Actualizar resumen</span>
          </button>
        </div>

        {detailError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {detailError}
          </div>
        )}

        {detailLoading && !detail ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-12 text-center text-sm text-[#64748B]">
            Cargando expediente completo del usuario...
          </div>
        ) : detail ? (
          <>
            {/* Profile Header + Quick Account Controls */}
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl font-bold text-[#0F1E36]">
                    {detail.profile.fullName}
                  </h1>
                  {liveAccountStatus === 'Activa' ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Activa
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-semibold inline-flex items-center gap-1">
                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                      Suspendida
                    </span>
                  )}
                  {selectedUser && (
                    <DecisionStatusLabel status={selectedUser.kycStatus} />
                  )}
                </div>
                <p className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium text-[#0F1E36]">{detail.profile.email || 'Sin correo'}</span>
                  <span>·</span>
                  <span className="font-mono">{detail.profile.phone || 'Sin teléfono'}</span>
                  <span>·</span>
                  <span>{detail.profile.city}</span>
                  <span>·</span>
                  <span>Registro: {String(detail.profile.createdAt).slice(0, 10)}</span>
                  <span>·</span>
                  <span>Acceso: {detail.profile.authProvider}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <select
                  aria-label="Rol del usuario en la plataforma"
                  value={liveRole}
                  onChange={(e) =>
                    onUpdateRole(detail.profile.id, e.target.value as UserRole)
                  }
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                >
                  <option value="conductor">Rol: Conductor</option>
                  <option value="anfitrion">Rol: Anfitrión</option>
                  <option value="ambos">Rol: Anfitrión y conductor</option>
                </select>

                <button
                  type="button"
                  onClick={() => onToggleSuspension(detail.profile.id)}
                  className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    liveAccountStatus === 'Activa'
                      ? 'border border-[#FCA5A5] bg-white hover:bg-[#FEF2F2] text-[#B91C1C]'
                      : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white'
                  }`}
                >
                  {liveAccountStatus === 'Activa' ? (
                    <>
                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Suspender cuenta</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reactivar cuenta</span>
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* 5 KPI Summary Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                <p className="text-xs font-medium text-[#64748B]">Viajes realizados</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[#0F1E36] tabular-nums">
                  {detail.summary.completedTrips}
                </p>
                <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                  {detail.summary.totalTrips} reservas ({detail.summary.tripsAsHost} anfitrión ·{' '}
                  {detail.summary.tripsAsGuest} conductor)
                </p>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                <p className="text-xs font-medium text-[#64748B]">Vehículos registrados</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[#0F1E36] tabular-nums">
                  {detail.summary.vehiclesTotal}
                </p>
                <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                  {detail.summary.vehiclesActive} publicados activos
                </p>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                <p className="text-xs font-medium text-[#64748B]">Pagos recibidos (liquidados)</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                  {formatCurrencyUsd(detail.summary.payoutsReceivedUsd)}
                </p>
                <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                  {detail.summary.payoutsReceivedCount} liquidación(es) completadas
                </p>
              </div>

              <div
                className={`rounded-xl p-4 border ${
                  detail.summary.payoutsPendingUsd > 0
                    ? 'bg-amber-50/70 border-amber-300'
                    : 'bg-white border-[#E2E8F0]'
                }`}
              >
                <p className="text-xs font-medium text-[#64748B]">Pagos pendientes al anfitrión</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[#0F1E36] tabular-nums">
                  {formatCurrencyUsd(detail.summary.payoutsPendingUsd)}
                </p>
                <p className="mt-1 text-[11px] text-amber-800 font-medium tabular-nums">
                  {detail.summary.payoutsPendingCount} orden(es) pendiente(s)
                </p>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                <p className="text-xs font-medium text-[#64748B]">Pagos emitidos (conductor)</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[#0F1E36] tabular-nums">
                  {formatCurrencyUsd(detail.summary.paymentsVerifiedUsd)}
                </p>
                <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                  {detail.summary.paymentsUnderReviewUsd > 0
                    ? `+ ${formatCurrencyUsd(detail.summary.paymentsUnderReviewUsd)} en validación`
                    : `${detail.summary.paymentsMadeCount} registro(s)`}
                </p>
              </div>
            </section>

            {/* Personal Identity + Host Payout Account */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-[#0F1E36] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                  <span>Datos personales e identificación</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                    <p className="text-[#64748B]">Nombres / Apellidos</p>
                    <p className="mt-0.5 font-semibold text-[#0F1E36]">
                      {detail.profile.firstName || '—'} / {detail.profile.lastName || '—'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                    <p className="text-[#64748B]">Fecha de nacimiento</p>
                    <p className="mt-0.5 font-semibold text-[#0F1E36] tabular-nums">
                      {detail.profile.birthDate ?? 'No registrada'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                    <p className="text-[#64748B]">Cédula / Pasaporte</p>
                    <p className="mt-0.5 font-semibold text-[#0F1E36] font-mono">
                      {detail.profile.nationalIdNumber
                        ? `${detail.profile.nationalIdType ?? 'V'}-${detail.profile.nationalIdNumber}`
                        : 'No registrada'}
                    </p>
                    {detail.profile.nationalIdExpiresAt && (
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        Vence: {detail.profile.nationalIdExpiresAt}
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                    <p className="text-[#64748B]">Licencia de conducir</p>
                    <p className="mt-0.5 font-semibold text-[#0F1E36] font-mono">
                      {detail.profile.driverLicenseNumber || 'No registrada'}
                      {detail.profile.driverLicenseGrade
                        ? ` (${detail.profile.driverLicenseGrade})`
                        : ''}
                    </p>
                    {detail.profile.driverLicenseExpiresAt && (
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        Vence: {detail.profile.driverLicenseExpiresAt}
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                    <p className="text-[#64748B]">Certificado médico vial</p>
                    <p className="mt-0.5 font-semibold text-[#0F1E36] tabular-nums">
                      {detail.profile.medicalCertExpiresAt
                        ? `Vence: ${detail.profile.medicalCertExpiresAt}`
                        : 'Sin fecha registrada'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                    <p className="text-[#64748B]">Saldo / Deuda pendiente</p>
                    <p
                      className={`mt-0.5 font-mono font-bold tabular-nums ${
                        detail.profile.outstandingDebtUsd > 0
                          ? 'text-red-700'
                          : 'text-[#0F1E36]'
                      }`}
                    >
                      {formatCurrencyUsd(detail.profile.outstandingDebtUsd)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Host Payout Method / Accounts */}
              <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[#0F1E36] flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[#0086A8]" aria-hidden="true" />
                    <span>Cuenta de cobro (Anfitrión)</span>
                  </h2>
                  {detail.profile.payoutMethod?.method_name && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                      {detail.profile.payoutMethod.method_name}
                    </span>
                  )}
                </div>

                {detail.profile.payoutMethod?.method_name &&
                (detail.profile.payoutMethod.fields?.length ?? 0) > 0 ? (
                  <div className="space-y-2.5">
                    {detail.profile.payoutMethod.fields!.map((field, idx) => {
                      const copyId = `user-payout-${idx}`;
                      const copied = copiedKey === copyId;
                      return (
                        <div
                          key={copyId}
                          className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] text-[#64748B]">{field.label}</p>
                            <p className="font-semibold text-[#0F1E36] break-all select-all">
                              {field.value}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(copyId, field.value)}
                            className="px-2.5 py-1 rounded-md bg-white border border-[#CBD5E1] hover:border-[#0F1E36] text-[11px] font-semibold text-[#0F1E36] inline-flex items-center gap-1 shrink-0"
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
                    {detail.profile.payoutMethod.updated_at && (
                      <p className="text-[11px] text-[#64748B]">
                        Actualizado:{' '}
                        {String(detail.profile.payoutMethod.updated_at).slice(0, 10)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 leading-relaxed">
                    Este usuario aún no ha registrado un método de cobro en{' '}
                    <strong>Mi Perfil → Datos de cuenta</strong>.
                  </div>
                )}
              </div>
            </section>

            {/* KYC Validations */}
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#0F1E36] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                  <span>Validaciones en 2 etapas (Nivel 1 Identidad · Nivel 2 Conducción)</span>
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-semibold ${
                      detail.profile.identityStatus === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : detail.profile.identityStatus === 'rejected'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    N1 Identidad: {detail.profile.identityStatus ?? detail.profile.kycStatus}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-semibold ${
                      detail.profile.drivingStatus === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : detail.profile.drivingStatus === 'rejected'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    N2 Conducción: {detail.profile.drivingStatus ?? detail.profile.kycStatus}
                  </span>
                </div>
              </div>

              {detail.profile.kycRejectionReason && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <strong>Observación de rechazo KYC:</strong> {detail.profile.kycRejectionReason}
                </div>
              )}

              {detail.kycDocuments.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No ha enviado documentos de validación KYC aún.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[#64748B] font-semibold">
                        <th className="py-2.5 px-3">Documento</th>
                        <th className="py-2.5 px-3">Estado</th>
                        <th className="py-2.5 px-3">Vencimiento</th>
                        <th className="py-2.5 px-3">Nota revisión</th>
                        <th className="py-2.5 px-3 text-right">Archivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {detail.kycDocuments.map((doc) => (
                        <tr key={doc.id}>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-[#0F1E36]">
                              {doc.label}{' '}
                              <span className="ml-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">
                                {doc.stage === 'nivel_1' ? 'Nivel 1' : 'Nivel 2'}
                              </span>
                            </p>
                            {doc.metadata?.capture_source === 'live_camera' && (
                              <p className="text-[11px] text-[#0086A8] font-mono mt-0.5">
                                Captura en vivo · {doc.metadata.captured_at_local}
                                {doc.metadata.timezone ? ` (${doc.metadata.timezone})` : ''}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                doc.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : doc.status === 'rejected'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {doc.status === 'approved'
                                ? 'Aprobado'
                                : doc.status === 'rejected'
                                  ? 'Rechazado'
                                  : 'En revisión'}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono text-[#475569]">
                            {doc.expiresAt ?? '—'}
                          </td>
                          <td className="py-3 px-3 text-[#64748B] max-w-[260px] truncate">
                            {doc.reviewerNote || '—'}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                void handleOpenSignedFile('kyc-documents', doc.storagePath)
                              }
                              className="inline-flex items-center gap-1 font-semibold text-[#2B4C7E] hover:underline"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Ver (60s)</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* User Vehicles */}
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#0F1E36] flex items-center gap-2">
                <Car className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>Vehículos del usuario ({detail.vehicles.length})</span>
              </h2>
              {detail.vehicles.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  Este usuario no tiene vehículos registrados.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {detail.vehicles.map((veh) => {
                    const badge = VEHICLE_STATUS_BADGES[veh.status] ?? {
                      label: veh.status,
                      cls: 'bg-slate-100 text-slate-700 border-slate-200',
                    };
                    return (
                      <div
                        key={veh.id}
                        className="rounded-xl border border-[#E2E8F0] p-3.5 flex items-center gap-3.5"
                      >
                        <div className="w-20 h-16 rounded-lg overflow-hidden bg-[#F1F5F9] border border-[#E2E8F0] shrink-0 flex items-center justify-center">
                          {veh.coverUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={veh.coverUrl}
                              alt={veh.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Car className="w-5 h-5 text-[#94A3B8]" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-bold text-[#0F1E36] truncate">
                              {veh.title} ({veh.year})
                            </p>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <p className="text-xs text-[#64748B]">
                            Placa: <strong className="font-mono text-[#0F1E36]">{veh.plate}</strong>{' '}
                            · {veh.city} · {veh.photosCount} fotos
                          </p>
                          <p className="text-xs font-mono font-semibold text-[#0F1E36]">
                            {formatCurrencyUsd(veh.dailyRateUsd)} / día
                          </p>
                          {veh.kyvRejectionReason && (
                            <p className="text-[11px] text-red-700 truncate">
                              Nota KYV: {veh.kyvRejectionReason}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Trips & Contracts */}
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#0F1E36] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>Viajes y contratos ({detail.trips.length})</span>
              </h2>
              {detail.trips.length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  No tiene viajes ni contratos registrados aún.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[#64748B] font-semibold">
                        <th className="py-2.5 px-3">Contrato</th>
                        <th className="py-2.5 px-3">Rol</th>
                        <th className="py-2.5 px-3">Vehículo</th>
                        <th className="py-2.5 px-3">Contraparte</th>
                        <th className="py-2.5 px-3">Fechas</th>
                        <th className="py-2.5 px-3">Estado</th>
                        <th className="py-2.5 px-3 text-right">Total / Neto anfitrión</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {detail.trips.map((trip) => {
                        const badge = BOOKING_STATUS_BADGES[trip.status] ?? {
                          label: trip.status,
                          cls: 'bg-slate-100 text-slate-700 border-slate-200',
                        };
                        return (
                          <tr key={trip.id}>
                            <td className="py-3 px-3 font-mono font-semibold text-[#2B4C7E]">
                              {trip.bookingCode}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  trip.roleInTrip === 'anfitrion'
                                    ? 'bg-[#0F1E36] text-white'
                                    : 'bg-[#F1F5F9] text-[#0F1E36]'
                                }`}
                              >
                                {trip.roleInTrip === 'anfitrion' ? 'Anfitrión' : 'Conductor'}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-semibold text-[#0F1E36]">{trip.vehicleTitle}</p>
                              <p className="text-[11px] font-mono text-[#64748B]">
                                {trip.vehiclePlate}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-[#0F1E36]">{trip.counterpartName}</td>
                            <td className="py-3 px-3 font-mono text-[#475569] whitespace-nowrap">
                              {trip.startDate} → {trip.endDate} ({trip.daysCount}d)
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <p className="font-semibold text-[#0F1E36]">
                                {formatCurrencyUsd(trip.totalPayableUsd)}
                              </p>
                              {trip.roleInTrip === 'anfitrion' && (
                                <p className="text-[11px] text-[#0086A8]">
                                  Neto: {formatCurrencyUsd(trip.hostNetPayoutUsd)}
                                </p>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Financial Movements: Pending Payouts / Received Payouts / Conductor Payments */}
            <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-[#0F1E36] flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#0086A8]" aria-hidden="true" />
                  <span>Resumen financiero del usuario</span>
                </h2>
                <div className="flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-lg overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setFinanceTab('pendientes')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      financeTab === 'pendientes'
                        ? 'bg-white text-[#0F1E36] font-semibold shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F1E36]'
                    }`}
                  >
                    Pagos pendientes ({pendingPayouts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceTab('recibidos')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      financeTab === 'recibidos'
                        ? 'bg-white text-[#0F1E36] font-semibold shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F1E36]'
                    }`}
                  >
                    Pagos recibidos ({receivedPayouts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinanceTab('emitidos')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      financeTab === 'emitidos'
                        ? 'bg-white text-[#0F1E36] font-semibold shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F1E36]'
                    }`}
                  >
                    Pagos emitidos ({detail.paymentsMade.length})
                  </button>
                </div>
              </div>

              <div className="p-5">
                {financeTab === 'pendientes' ? (
                  pendingPayouts.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4 text-center">
                      No tiene órdenes de pago pendientes por liquidar.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] text-[#64748B] font-semibold">
                            <th className="py-2.5 px-3">Contrato</th>
                            <th className="py-2.5 px-3">Tipo</th>
                            <th className="py-2.5 px-3">Método</th>
                            <th className="py-2.5 px-3">Generado</th>
                            <th className="py-2.5 px-3 text-right">Monto pendiente</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {pendingPayouts.map((po) => (
                            <tr key={po.id} className="bg-amber-50/30">
                              <td className="py-3 px-3 font-mono font-semibold text-[#2B4C7E]">
                                {po.bookingCode}
                              </td>
                              <td className="py-3 px-3 text-[#0F1E36]">
                                {po.payoutType === 'host_settlement'
                                  ? 'Liquidación anfitrión'
                                  : po.payoutType === 'deposit_refund'
                                    ? 'Devolución depósito'
                                    : 'Reembolso'}
                              </td>
                              <td className="py-3 px-3 text-[#475569]">{po.method}</td>
                              <td className="py-3 px-3 font-mono text-[#64748B]">
                                {String(po.createdAt).slice(0, 10)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-amber-800">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                  {formatCurrencyUsd(po.amountUsd)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : financeTab === 'recibidos' ? (
                  receivedPayouts.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4 text-center">
                      No ha recibido liquidaciones completadas aún.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] text-[#64748B] font-semibold">
                            <th className="py-2.5 px-3">Contrato</th>
                            <th className="py-2.5 px-3">Método</th>
                            <th className="py-2.5 px-3">Referencia</th>
                            <th className="py-2.5 px-3">Liquidado el</th>
                            <th className="py-2.5 px-3 text-right">Monto recibido</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {receivedPayouts.map((po) => (
                            <tr key={po.id}>
                              <td className="py-3 px-3 font-mono font-semibold text-[#2B4C7E]">
                                {po.bookingCode}
                              </td>
                              <td className="py-3 px-3 text-[#0F1E36]">{po.method}</td>
                              <td className="py-3 px-3 font-mono text-[#475569]">
                                {po.referenceCode ?? '—'}
                              </td>
                              <td className="py-3 px-3 font-mono text-[#64748B]">
                                {String(po.processedAt ?? po.createdAt).slice(0, 10)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                                {formatCurrencyUsd(po.amountUsd)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : detail.paymentsMade.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-4 text-center">
                    Este usuario no ha registrado pagos como conductor.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-[#64748B] font-semibold">
                          <th className="py-2.5 px-3">Contrato</th>
                          <th className="py-2.5 px-3">Método / Referencia</th>
                          <th className="py-2.5 px-3">Fecha</th>
                          <th className="py-2.5 px-3">Estado</th>
                          <th className="py-2.5 px-3">Comprobante</th>
                          <th className="py-2.5 px-3 text-right">Monto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {detail.paymentsMade.map((pm) => (
                          <tr key={pm.id}>
                            <td className="py-3 px-3 font-mono font-semibold text-[#2B4C7E]">
                              {pm.bookingCode}
                            </td>
                            <td className="py-3 px-3">
                              <span className="font-semibold text-[#0F1E36]">{pm.method}</span>{' '}
                              <span className="text-[#64748B]">· Ref {pm.referenceCode ?? '—'}</span>
                            </td>
                            <td className="py-3 px-3 font-mono text-[#64748B]">
                              {pm.paidAtDate ?? String(pm.createdAt).slice(0, 10)}
                            </td>
                            <td className="py-3 px-3 font-semibold">
                              {pm.status === 'verified' ? (
                                <span className="text-emerald-700">Validado</span>
                              ) : pm.status === 'rejected' ? (
                                <span className="text-red-700">Rechazado</span>
                              ) : (
                                <span className="text-amber-700">En validación</span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {pm.receiptStoragePath ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleOpenSignedFile(
                                      'payment-receipts',
                                      pm.receiptStoragePath!
                                    )
                                  }
                                  className="inline-flex items-center gap-1 font-semibold text-[#2B4C7E] hover:underline"
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Ver (60s)</span>
                                </button>
                              ) : (
                                <span className="text-[#94A3B8]">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-[#0F1E36]">
                              {formatCurrencyUsd(pm.amountUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
          Usuarios y anfitriones
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Directorio de conductores y propietarios registrados. Pulsa <strong>Ver</strong> para consultar su expediente completo, cuenta de cobro, validaciones, vehículos, viajes y pagos.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="users-search" className="sr-only">
              Buscar usuarios por nombre, correo, ciudad o teléfono
            </label>
            <Search
              className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="users-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, correo electrónico, teléfono o ciudad..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#00B4D8]"
            />
          </div>

          <select
            aria-label="Filtrar por estado de cuenta"
            value={accountFilter}
            onChange={(e) =>
              setAccountFilter(
                e.target.value as 'todas' | 'Activa' | 'Suspendida'
              )
            }
            className="min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
          >
            <option value="todas">Todas las cuentas</option>
            <option value="Activa">Activas</option>
            <option value="Suspendida">Suspendidas</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg self-start overflow-x-auto">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'anfitrion', label: 'Anfitriones' },
              { id: 'conductor', label: 'Conductores' },
              { id: 'ambos', label: 'Ambos roles' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                roleFilter === tab.id
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {filteredUsers.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[#0F1E36]">
              No se encontraron usuarios con esos criterios
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setRoleFilter('todos');
                setAccountFilter('todas');
              }}
              className="mt-3 min-h-[38px] px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36]"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                  <th className="py-3 px-4 whitespace-nowrap">Usuario</th>
                  <th className="py-3 px-4 whitespace-nowrap">Rol y ciudad</th>
                  <th className="py-3 px-4 whitespace-nowrap">KYC</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Actividad
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Volumen
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Cuenta</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {filteredUsers.map((user) => (
                  <tr
                    key={user.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-3.5 px-4 min-w-[200px]">
                      <p className="font-medium text-[#0F1E36]">
                        {user.fullName}
                      </p>
                      <p className="text-xs text-[#64748B]">{user.email}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="text-xs font-medium text-[#0F1E36]">
                        {ROLE_LABELS[user.role]}
                      </p>
                      <p className="text-xs text-[#64748B]">{user.city}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <DecisionStatusLabel status={user.kycStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap text-xs text-[#64748B] tabular-nums">
                      <p className="font-semibold text-[#0F1E36]">
                        {user.tripsCompleted} viajes
                      </p>
                      <p>{user.vehiclesCount} carros</p>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono text-sm font-semibold text-[#0F1E36] tabular-nums">
                      {formatCurrencyUsd(user.totalVolumeUsd)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {user.accountStatus === 'Activa' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Activa
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                          <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                          Suspendida
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedUserId(user.id)}
                        aria-label={`Ver resumen de ${user.fullName}`}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ver</span>
                      </button>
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
