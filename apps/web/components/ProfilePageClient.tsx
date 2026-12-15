'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { getDocTypeLabel } from '@ruedalo/types';
import {
  LogOut,
  ShieldCheck,
  Car,
  User,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import IdentityVerificationSection from '@/components/IdentityVerificationSection';
import VehicleVerificationSection from '@/components/VehicleVerificationSection';
import { useAuthStore } from '@/lib/use-auth-store';
import { useRuedaloStore } from '@/lib/use-ruedalo-store';
import {
  computeIdentityProgress,
  getInitials,
  getProviderLabel,
  getStatusLabel,
  type UserRole,
} from '@/lib/auth-verification';

type ProfileTab = 'identidad' | 'publicaciones' | 'carros' | 'datos';

interface DbKycDoc {
  id: string;
  doc_type: string;
  storage_path: string;
  status: string;
  reviewer_note: string | null;
  created_at: string;
}

interface DbMyVehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  plate: string;
  city: string;
  daily_rate_usd: number;
  status: string;
}

export default function ProfilePageClient() {
  const router = useRouter();
  const {
    user,
    identity,
    vehicleVerifications,
    updateProfile,
    signOut,
    submitIdentityDocument,
    submitDriverLicense,
    submitMedicalSelfie,
    verifyPhone,
    submitVehicleVerification,
  } = useAuthStore();
  const { customVehicles } = useRuedaloStore();

  const [activeTab, setActiveTab] = useState<ProfileTab>('identidad');

  // Account edit fields (synced lazily on edit or from DB)
  const [editFirstName, setEditFirstName] = useState<string | null>(null);
  const [editLastName, setEditLastName] = useState<string | null>(null);
  const [editPhone, setEditPhone] = useState<string | null>(null);
  const [editCity, setEditCity] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<UserRole | null>(null);
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editDocType, setEditDocType] = useState<'V' | 'E' | 'P'>('V');
  const [editDocNumber, setEditDocNumber] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [vehicleActionBusyId, setVehicleActionBusyId] = useState<string | null>(null);
  const [counterOfferInputs, setCounterOfferInputs] = useState<Record<string, string>>({});

  const [dbKycStatus, setDbKycStatus] = useState<string>('not_submitted');
  const [dbKycReason, setDbKycReason] = useState<string | null>(null);
  const [dbKycDocs, setDbKycDocs] = useState<DbKycDoc[]>([]);
  const [myVehicles, setMyVehicles] = useState<DbMyVehicle[]>([]);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const supabase = createBrowserSupabaseClient();

    const loadDbProfileData = async () => {
      await supabase.rpc('sync_expired_kyc_for_client', { p_client_id: user.id });
      const [profRes, docsRes, vehRes] = await Promise.all([
        supabase
          .from('clients')
          .select('kyc_status, kyc_rejection_reason, first_name, last_name, full_name, phone_whatsapp, birth_date, national_id_type, national_id_number')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('kyc_documents')
          .select('id, doc_type, storage_path, status, reviewer_note, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('vehicles')
          .select('id, make, model, year, plate, city, daily_rate_usd, status')
          .eq('host_id', user.id)
          .order('created_at', { ascending: false }),
      ]);

      if (!active) return;
      if (profRes.data) {
        const p = profRes.data;
        setDbKycStatus(p.kyc_status ?? 'not_submitted');
        setDbKycReason(p.kyc_rejection_reason ?? null);
        if (p.first_name) setEditFirstName((prev) => prev ?? p.first_name);
        if (p.last_name) setEditLastName((prev) => prev ?? p.last_name);
        if (p.phone_whatsapp) setEditPhone((prev) => prev ?? p.phone_whatsapp);
        if (p.birth_date) setEditBirthDate((prev) => prev || p.birth_date);
        if (p.national_id_type) setEditDocType(p.national_id_type as 'V' | 'E' | 'P');
        if (p.national_id_number) setEditDocNumber((prev) => prev || p.national_id_number);
      }
      if (docsRes.data) {
        const deduped = new Map<string, DbKycDoc>();
        for (const doc of docsRes.data as DbKycDoc[]) {
          if (!deduped.has(doc.doc_type)) {
            deduped.set(doc.doc_type, doc);
          }
        }
        setDbKycDocs(Array.from(deduped.values()));
      }
      if (vehRes.data) setMyVehicles(vehRes.data as DbMyVehicle[]);
    };

    void loadDbProfileData();
    return () => {
      active = false;
    };
  }, [user?.id, reloadTick]);

  const dbDocStatuses = dbKycDocs.reduce<Record<string, string>>((acc, doc) => {
    acc[doc.doc_type] = doc.status;
    return acc;
  }, {});
  const dbDocNotes = dbKycDocs.reduce<Record<string, string | null>>((acc, doc) => {
    acc[doc.doc_type] = doc.reviewer_note ?? null;
    return acc;
  }, {});
  const pendingDbDocs = dbKycDocs.filter((d) => d.status === 'pending_review');
  const rejectedDbDocs = dbKycDocs.filter((d) => d.status === 'rejected');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'publicaciones' || tabParam === 'carros' || tabParam === 'datos' || tabParam === 'identidad') {
      setActiveTab(tabParam);
    }
    const docParam = params.get('doc');
    const hash = window.location.hash;
    const targetId = docParam ? `doc-${docParam}` : hash.startsWith('#doc-') ? hash.slice(1) : null;
    if (targetId) {
      setActiveTab('identidad');
      setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 250);
    }
  }, [dbKycDocs.length]);

  const identityProgress = computeIdentityProgress(identity);

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
        <Navbar />

        <main className="flex-1 py-16 sm:py-24">
          <div className="max-w-lg mx-auto px-4 sm:px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center mx-auto text-[#2B4C7E]">
              <User className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Inicia sesión para ver tu perfil
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#64748B] leading-relaxed">
              Desde tu perfil puedes completar los métodos de validación de
              identidad y subir la documentación de tus carros.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row justify-center gap-3">
              <Link
                href="/ingresar"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Iniciar sesión</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/registro"
                className="min-h-[46px] px-6 py-3 rounded-xl border border-[#CBD5E1] text-[#0F1E36] text-sm font-medium hover:bg-[#F8FAFC] inline-flex items-center justify-center transition-colors"
              >
                Crear cuenta
              </Link>
            </div>
          </div>
        </main>

        <Footer />
      </div>
    );
  }

  const nameParts = user.fullName.trim().split(/\s+/);
  const currentFirstName = editFirstName ?? nameParts[0] ?? '';
  const currentLastName = editLastName ?? nameParts.slice(1).join(' ');
  const currentName = `${currentFirstName} ${currentLastName}`.trim();
  const currentPhone = editPhone ?? user.phone;
  const currentCity = editCity ?? user.city;
  const currentRole = editRole ?? user.role;

  const handleVehicleStatusChange = async (
    vehicleId: string,
    nextStatus: 'approved' | 'paused' | 'rejected'
  ) => {
    setVehicleActionBusyId(vehicleId);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase
        .from('vehicles')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', vehicleId)
        .eq('host_id', user.id);
      if (!error) {
        setMyVehicles((prev) =>
          prev.map((v) => (v.id === vehicleId ? { ...v, status: nextStatus } : v))
        );
      }
    } finally {
      setVehicleActionBusyId(null);
    }
  };

  const handleHostCounterOffer = async (vehicleId: string) => {
    const raw = Number(counterOfferInputs[vehicleId] ?? 0);
    if (Number.isNaN(raw) || raw < 10) return;
    setVehicleActionBusyId(vehicleId);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase
        .from('vehicles')
        .update({
          daily_rate_usd: Math.round(raw),
          status: 'pending_review',
          updated_at: new Date().toISOString(),
        })
        .eq('id', vehicleId)
        .eq('host_id', user.id);
      if (!error) {
        setMyVehicles((prev) =>
          prev.map((v) =>
            v.id === vehicleId
              ? { ...v, daily_rate_usd: Math.round(raw), status: 'pending_review' }
              : v
          )
        );
      }
    } finally {
      setVehicleActionBusyId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setSavedNotice(false);

    if (currentFirstName.trim().length < 2 || currentLastName.trim().length < 2) {
      setProfileError('Ingresa tus nombres y apellidos.');
      return;
    }

    if (editBirthDate) {
      const birth = new Date(editBirthDate);
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        age -= 1;
      }
      if (Number.isNaN(age) || age < 21) {
        setProfileError('Debes tener al menos 21 años para alquilar o publicar en RUEDALO.');
        return;
      }
    }

    const supabase = createBrowserSupabaseClient();
    await supabase
      .from('clients')
      .update({
        first_name: currentFirstName.trim(),
        last_name: currentLastName.trim(),
        full_name: currentName,
        phone_whatsapp: currentPhone.trim(),
        birth_date: editBirthDate || null,
        national_id_type: editDocType,
        national_id_number: editDocNumber.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    await updateProfile({
      fullName: currentName,
      phone: currentPhone.trim(),
      city: currentCity.trim(),
      role: currentRole,
      ...(editBirthDate ? { birthDate: editBirthDate } : {}),
      ...(editDocNumber.trim()
        ? { nationalIdType: editDocType, nationalIdNumber: editDocNumber.trim() }
        : {}),
    });
    setSavedNotice(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          {/* Profile header */}
          <div className="pb-8 border-b border-[#E2E8F0] flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#0F1E36] text-white font-display text-lg font-bold flex items-center justify-center shrink-0">
                {getInitials(user.fullName)}
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36] truncate">
                  {user.fullName}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#64748B] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span>{user.email}</span>
                  <span aria-hidden="true">·</span>
                  <span>Acceso con {getProviderLabel(user.provider)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Identidad:{' '}
                    {dbKycStatus === 'approved'
                      ? 'Verificado'
                      : dbKycStatus === 'rejected'
                        ? 'Requiere corrección'
                        : dbKycStatus === 'pending_review'
                          ? 'En revisión (< 24 h)'
                          : getStatusLabel(identityProgress.overallStatus)}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                signOut();
                router.push('/ingresar');
              }}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0F1E36] hover:bg-[#F8FAFC] inline-flex items-center justify-center gap-2 self-start md:self-auto transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </div>

          {/* Live DB Validation Status Banner */}
          {dbKycStatus === 'approved' && (
            <div className="mt-6 rounded-xl border border-[#00B4D8]/40 bg-[#F0FDFA] p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#0086A8] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[#0F1E36]">
                  ¡Felicidades! Tu validación ha sido creada y aprobada con éxito.
                </p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Ya puedes alquilar vehículos y publicar tus propios carros en RUEDALO.
                </p>
              </div>
            </div>
          )}

          {dbKycStatus === 'pending_review' && pendingDbDocs.length > 0 && (
            <div className="mt-6 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#2B4C7E]">
                <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Archivos en espera de validación por un administrador</span>
              </div>
              <ul className="space-y-1 text-xs text-[#64748B]">
                {pendingDbDocs.map((doc) => (
                  <li key={doc.id} className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-[#2B4C7E] shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-[#0F1E36] shrink-0">{getDocTypeLabel(doc.doc_type)}</span>
                    <span className="truncate">· {doc.storage_path.split('/').pop()}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(dbKycStatus === 'rejected' || rejectedDbDocs.length > 0) && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 space-y-1.5">
              <p className="font-bold text-red-800">
                Documentos que requieren actualización:
              </p>
              {rejectedDbDocs.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1">
                  {rejectedDbDocs.map((doc) => (
                    <li key={doc.id}>
                      <strong>{getDocTypeLabel(doc.doc_type)}:</strong>{' '}
                      {doc.reviewer_note || dbKycReason || 'Por favor vuelve a subir este documento.'}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{dbKycReason ?? 'Por favor vuelve a subir los documentos observados.'}</p>
              )}
            </div>
          )}

          {/* Profile section tabs */}
          <div
            role="tablist"
            aria-label="Secciones del perfil"
            className="mt-6 flex items-center gap-2 overflow-x-auto pb-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'identidad'}
              onClick={() => setActiveTab('identidad')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'identidad'
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>
                Validación de identidad ({identityProgress.completed}/
                {identityProgress.total})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'publicaciones'}
              onClick={() => setActiveTab('publicaciones')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'publicaciones'
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <Car className="w-4 h-4" aria-hidden="true" />
              <span>Mis publicaciones ({myVehicles.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'carros'}
              onClick={() => setActiveTab('carros')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'carros'
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <Car className="w-4 h-4" aria-hidden="true" />
              <span>Validación de carros ({vehicleVerifications.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'datos'}
              onClick={() => setActiveTab('datos')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'datos'
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <User className="w-4 h-4" aria-hidden="true" />
              <span>Datos de cuenta</span>
            </button>
          </div>

          {/* Active tab content */}
          <div className="mt-8">
            {activeTab === 'identidad' && (
              <IdentityVerificationSection
                identity={identity}
                dbKycStatus={dbKycStatus}
                dbDocStatuses={dbDocStatuses}
                dbDocNotes={dbDocNotes}
                onDocumentUploaded={() => setReloadTick((t) => t + 1)}
                onVerifyPhone={verifyPhone}
                onSubmitDocument={submitIdentityDocument}
                onSubmitLicense={submitDriverLicense}
                onSubmitMedicalSelfie={submitMedicalSelfie}
              />
            )}

            {activeTab === 'publicaciones' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                      Mis publicaciones
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Vehículos registrados bajo tu cuenta y su estado de aprobación KYV.
                    </p>
                  </div>
                  <Link
                    href="/publicar"
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Publicar vehículo</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {myVehicles.length === 0 ? (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                    Aún no has publicado ningún vehículo.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myVehicles.map((veh) => (
                      <div
                        key={veh.id}
                        className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-sm font-bold text-[#0F1E36]">
                              {veh.make} {veh.model} ({veh.year})
                            </p>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Placa: {veh.plate} · {veh.city} ·{' '}
                              {veh.daily_rate_usd > 0
                                ? `$${veh.daily_rate_usd}/día`
                                : 'Tarifa por asignar'}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${
                              veh.status === 'approved'
                                ? 'bg-[#F0FDFA] text-[#0086A8]'
                                : veh.status === 'price_pending_host'
                                  ? 'bg-[#E6F9FD] text-[#0F1E36]'
                                  : veh.status === 'paused'
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : veh.status === 'rejected'
                                      ? 'bg-red-50 text-red-700'
                                      : 'bg-[#F1F5F9] text-[#2B4C7E]'
                            }`}
                          >
                            {veh.status === 'approved'
                              ? 'Publicado'
                              : veh.status === 'price_pending_host'
                                ? 'Tarifa asignada'
                                : veh.status === 'paused'
                                  ? 'Pausado'
                                  : veh.status === 'rejected'
                                    ? 'Rechazado'
                                    : 'En validación'}
                          </span>
                        </div>

                        {veh.status === 'price_pending_host' && (
                          <div className="rounded-lg border border-[#00B4D8]/30 bg-[#F0FDFA] p-3 space-y-2.5">
                            <p className="text-xs text-[#0F1E36]">
                              <strong>Contraoferta de tarifa por 24h:</strong>{' '}
                              <strong>${veh.daily_rate_usd}/día</strong>. Puedes aceptarla o enviar una contraoferta a administración.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={vehicleActionBusyId === veh.id}
                                onClick={() => void handleVehicleStatusChange(veh.id, 'approved')}
                                className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold transition-colors disabled:opacity-50"
                              >
                                Aceptar y publicar
                              </button>
                              <input
                                type="number"
                                min={10}
                                max={1000}
                                value={counterOfferInputs[veh.id] ?? ''}
                                onChange={(e) =>
                                  setCounterOfferInputs((prev) => ({
                                    ...prev,
                                    [veh.id]: e.target.value,
                                  }))
                                }
                                placeholder="Tu contraoferta USD"
                                className="w-36 min-h-[34px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F1E36]"
                              />
                              <button
                                type="button"
                                disabled={vehicleActionBusyId === veh.id || Number(counterOfferInputs[veh.id] ?? 0) < 10}
                                onClick={() => void handleHostCounterOffer(veh.id)}
                                className="min-h-[34px] px-3.5 py-1.5 rounded-lg border border-[#2B4C7E] bg-white hover:bg-[#F8FAFC] text-[#2B4C7E] text-xs font-semibold transition-colors disabled:opacity-50"
                              >
                                Contraofertar
                              </button>
                              <button
                                type="button"
                                disabled={vehicleActionBusyId === veh.id}
                                onClick={() => void handleVehicleStatusChange(veh.id, 'paused')}
                                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold transition-colors disabled:opacity-50"
                              >
                                Pausar
                              </button>
                            </div>
                          </div>
                        )}

                        {veh.status === 'approved' && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={vehicleActionBusyId === veh.id}
                              onClick={() => void handleVehicleStatusChange(veh.id, 'paused')}
                              className="min-h-[34px] px-3.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F1E36] text-xs font-semibold transition-colors disabled:opacity-50"
                            >
                              {vehicleActionBusyId === veh.id ? 'Pausando...' : 'Pausar publicación'}
                            </button>
                          </div>
                        )}

                        {veh.status === 'paused' && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={vehicleActionBusyId === veh.id}
                              onClick={() => void handleVehicleStatusChange(veh.id, 'approved')}
                              className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold transition-colors disabled:opacity-50"
                            >
                              {vehicleActionBusyId === veh.id ? 'Reactivando...' : 'Reactivar publicación'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'carros' && (
              <VehicleVerificationSection
                userVehicles={customVehicles}
                verifications={vehicleVerifications}
                onSubmitVerification={submitVehicleVerification}
              />
            )}

            {activeTab === 'datos' && (
              <form
                onSubmit={handleSaveProfile}
                className="max-w-2xl rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-7 space-y-5"
              >
                <div className="pb-4 border-b border-[#E2E8F0]">
                  <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                    Información personal
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Estos datos se usan para prellenar tus reservas y
                    publicaciones.
                  </p>
                </div>

                {profileError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                  >
                    {profileError}
                  </div>
                )}

                {savedNotice && (
                  <div
                    role="status"
                    className="rounded-xl bg-[#F8FAFC] border border-[#00B4D8]/40 px-4 py-3 text-xs font-medium text-[#0F1E36] flex items-center gap-2"
                  >
                    <CheckCircle2
                      className="w-4 h-4 text-[#0086A8]"
                      aria-hidden="true"
                    />
                    <span>Cambios guardados en tu perfil.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prof-first-name"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Nombres
                    </label>
                    <input
                      id="prof-first-name"
                      type="text"
                      value={currentFirstName}
                      onChange={(e) => {
                        setEditFirstName(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prof-last-name"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Apellidos
                    </label>
                    <input
                      id="prof-last-name"
                      type="text"
                      value={currentLastName}
                      onChange={(e) => {
                        setEditLastName(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prof-phone"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Teléfono / WhatsApp
                    </label>
                    <input
                      id="prof-phone"
                      type="tel"
                      value={currentPhone}
                      onChange={(e) => {
                        setEditPhone(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prof-city"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Ciudad principal
                    </label>
                    <input
                      id="prof-city"
                      type="text"
                      value={currentCity}
                      onChange={(e) => {
                        setEditCity(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prof-role"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Perfil en RUEDALO
                    </label>
                    <select
                      id="prof-role"
                      value={currentRole}
                      onChange={(e) => {
                        setEditRole(e.target.value as UserRole);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    >
                      <option value="conductor">Conductor (Alquilar)</option>
                      <option value="anfitrion">Anfitrión (Publicar carros)</option>
                      <option value="ambos">Conductor y Anfitrión</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="prof-birth"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Fecha de nacimiento (mín. 21 años)
                    </label>
                    <input
                      id="prof-birth"
                      type="date"
                      value={editBirthDate}
                      onChange={(e) => {
                        setEditBirthDate(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prof-doc-type"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Tipo de documento
                    </label>
                    <select
                      id="prof-doc-type"
                      value={editDocType}
                      onChange={(e) => {
                        setEditDocType(e.target.value as 'V' | 'E' | 'P');
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    >
                      <option value="V">Cédula (V)</option>
                      <option value="E">Cédula Extranjero (E)</option>
                      <option value="P">Pasaporte (P)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="prof-doc-number"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Número de Cédula / Pasaporte
                    </label>
                    <input
                      id="prof-doc-number"
                      type="text"
                      value={editDocNumber}
                      onChange={(e) => {
                        setEditDocNumber(e.target.value);
                        setSavedNotice(false);
                      }}
                      placeholder="Ej. 24567890"
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-sm font-semibold transition-colors"
                  >
                    Guardar cambios
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
