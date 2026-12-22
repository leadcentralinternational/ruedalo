'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { calculateAgeFromIsoDate, getDocTypeLabel } from '@ruedalo/types';
import { resolveVehiclePhotoUrl } from '@/lib/rental-logic';
import { uploadPrivateKyvDocument } from '@/lib/storage-client';
import {
  LogOut,
  ShieldCheck,
  Car,
  User,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Upload,
  Pencil,
  Wallet,
  Plus,
  Trash2,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import IdentityVerificationSection, {
  type DbClientKycSnapshot,
} from '@/components/IdentityVerificationSection';
import VehicleEditModal, {
  type EditableVehicleRecord,
} from '@/components/VehicleEditModal';
import { useNotifications } from '@/components/NotificationsProvider';
import { useAuthStore } from '@/lib/use-auth-store';
import {
  computeIdentityProgress,
  getInitials,
  getProviderLabel,
  getStatusLabel,
  type SelfieCaptureMetadata,
  type UserRole,
} from '@/lib/auth-verification';

type ProfileTab = 'identidad' | 'publicaciones' | 'carros' | 'datos';

interface DbKycDoc {
  id: string;
  doc_type: string;
  storage_path: string;
  status: string;
  reviewer_note: string | null;
  metadata_json?: SelfieCaptureMetadata | null;
  created_at: string;
}

type DbMyVehicle = EditableVehicleRecord;

interface DbVehicleDoc {
  id: string;
  vehicle_id: string;
  doc_type: string;
  storage_path: string;
  status: string;
  reviewer_note: string | null;
  created_at: string;
}

interface SystemPaymentMethodOption {
  id: string;
  name: string;
  fields_json: { label: string; value: string }[];
}

interface HostPayoutMethodConfig {
  payment_method_id?: string;
  method_name: string;
  fields: { label: string; value: string }[];
  updated_at?: string;
}

const DEFAULT_ENABLED_PAYMENTS = ['Tarjeta', 'Zelle', 'Binance Pay', 'Pago Móvil'];

function getDefaultHostFieldsForMethod(
  methodName: string,
  adminMethods: SystemPaymentMethodOption[]
): { label: string; value: string }[] {
  const matched = adminMethods.find(
    (m) => m.name.trim().toLowerCase() === methodName.trim().toLowerCase()
  );
  if (matched && matched.fields_json.length > 0) {
    return matched.fields_json.map((f) => ({ label: f.label, value: '' }));
  }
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

export default function ProfilePageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    authLoading,
    identity,
    updateProfile,
    signOut,
    submitIdentityDocument,
    submitIdentitySelfie,
    submitDriverLicense,
    submitMedicalCert,
  } = useAuthStore();
  const { lastEventTick } = useNotifications();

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

  const [dbClient, setDbClient] = useState<DbClientKycSnapshot | null>(null);
  const [dbKycStatus, setDbKycStatus] = useState<string>('not_submitted');
  const [dbKycReason, setDbKycReason] = useState<string | null>(null);
  const [dbIdentityStatus, setDbIdentityStatus] = useState<string>('not_submitted');
  const [dbDrivingStatus, setDbDrivingStatus] = useState<string>('not_submitted');
  const [dbKycDocs, setDbKycDocs] = useState<DbKycDoc[]>([]);
  const [myVehicles, setMyVehicles] = useState<DbMyVehicle[]>([]);
  const [myVehicleDocs, setMyVehicleDocs] = useState<Record<string, DbVehicleDoc[]>>({});
  const [kyvResendFiles, setKyvResendFiles] = useState<Record<string, File | null>>({});
  const [kyvResendBusy, setKyvResendBusy] = useState<string | null>(null);
  const [kyvToast, setKyvToast] = useState<string | null>(null);
  const [editingVehicle, setEditingVehicle] = useState<DbMyVehicle | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Host payout method state (for Datos de cuenta)
  const [enabledPaymentOptions, setEnabledPaymentOptions] = useState<string[]>(
    DEFAULT_ENABLED_PAYMENTS
  );
  const [systemPaymentMethods, setSystemPaymentMethods] = useState<SystemPaymentMethodOption[]>([]);
  const [savedPayoutMethod, setSavedPayoutMethod] = useState<HostPayoutMethodConfig | null>(null);
  const [selectedPayoutMethodName, setSelectedPayoutMethodName] = useState<string>(
    DEFAULT_ENABLED_PAYMENTS[0]
  );
  const [payoutCustomFields, setPayoutCustomFields] = useState<{ label: string; value: string }[]>(
    () => getDefaultHostFieldsForMethod(DEFAULT_ENABLED_PAYMENTS[0], [])
  );
  const payoutInitializedRef = useRef(false);
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [payoutSavedNotice, setPayoutSavedNotice] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const supabase = createBrowserSupabaseClient();

    const loadDbProfileData = async () => {
      await supabase.rpc('sync_expired_kyc_for_client', { p_client_id: user.id });
      const [profRes, docsRes, vehRes, methodsRes, settingsRes] = await Promise.all([
        supabase
          .from('clients')
          .select(
            'kyc_status, kyc_rejection_reason, identity_status, identity_rejection_reason, driving_status, driving_rejection_reason, first_name, last_name, full_name, phone_whatsapp, birth_date, national_id_type, national_id_number, national_id_expires_at, driver_license_number, driver_license_grade, driver_license_expires_at, medical_cert_number, medical_cert_expires_at, payout_method_json'
          )
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('kyc_documents')
          .select('id, doc_type, storage_path, status, reviewer_note, metadata_json, created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('vehicles')
          .select(
            'id, make, model, year, plate, city, body_type, transmission, fuel_type, seats, daily_rate_usd, airport_delivery_available, description, status, kyv_rejection_reason, vehicle_photos(id, object_key, public_url, is_cover, sort_order)'
          )
          .eq('host_id', user.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('payment_methods')
          .select('id, name, fields_json')
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
        supabase
          .from('system_settings')
          .select('value_json')
          .eq('key', 'platform_settings')
          .maybeSingle(),
      ]);

      if (!active) return;
      const activeMethods = (methodsRes.data ?? []) as SystemPaymentMethodOption[];
      setSystemPaymentMethods(activeMethods);

      const settingsObj = settingsRes.data?.value_json as
        | { enabledPayments?: string[] }
        | null
        | undefined;
      const allowedList =
        Array.isArray(settingsObj?.enabledPayments) && settingsObj.enabledPayments.length > 0
          ? settingsObj.enabledPayments
          : DEFAULT_ENABLED_PAYMENTS;
      setEnabledPaymentOptions(allowedList);

      if (profRes.data) {
        const p = profRes.data;
        setDbClient(p as DbClientKycSnapshot);
        setDbKycStatus(p.kyc_status ?? 'not_submitted');
        setDbKycReason(p.kyc_rejection_reason ?? null);
        setDbIdentityStatus(p.identity_status ?? 'not_submitted');
        setDbDrivingStatus(p.driving_status ?? 'not_submitted');
        if (p.first_name) setEditFirstName((prev) => prev ?? p.first_name);
        if (p.last_name) setEditLastName((prev) => prev ?? p.last_name);
        if (p.phone_whatsapp) setEditPhone((prev) => prev ?? p.phone_whatsapp);
        if (p.birth_date) setEditBirthDate((prev) => prev || p.birth_date);
        if (p.national_id_type) setEditDocType(p.national_id_type as 'V' | 'E' | 'P');
        if (p.national_id_number) setEditDocNumber((prev) => prev || p.national_id_number);

        const storedPayout = p.payout_method_json as HostPayoutMethodConfig | null;
        if (storedPayout && typeof storedPayout === 'object' && storedPayout.method_name) {
          setSavedPayoutMethod(storedPayout);
          if (!payoutInitializedRef.current) {
            const matchedAllowed = allowedList.find(
              (a) => a.trim().toLowerCase() === storedPayout.method_name.trim().toLowerCase()
            );
            const nextMethod = matchedAllowed ?? allowedList[0] ?? storedPayout.method_name;
            setSelectedPayoutMethodName(nextMethod);
            if (matchedAllowed && (storedPayout.fields?.length ?? 0) > 0) {
              setPayoutCustomFields(
                storedPayout.fields.map((f) => ({ label: f.label, value: f.value }))
              );
            } else {
              setPayoutCustomFields(getDefaultHostFieldsForMethod(nextMethod, activeMethods));
            }
            payoutInitializedRef.current = true;
          }
        } else if (!payoutInitializedRef.current) {
          const initialMethod = allowedList[0] ?? DEFAULT_ENABLED_PAYMENTS[0];
          setSelectedPayoutMethodName(initialMethod);
          setPayoutCustomFields(getDefaultHostFieldsForMethod(initialMethod, activeMethods));
          payoutInitializedRef.current = true;
        }
      } else if (!payoutInitializedRef.current) {
        const initialMethod = allowedList[0] ?? DEFAULT_ENABLED_PAYMENTS[0];
        setSelectedPayoutMethodName(initialMethod);
        setPayoutCustomFields(getDefaultHostFieldsForMethod(initialMethod, activeMethods));
        payoutInitializedRef.current = true;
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
      if (vehRes.data) {
        const vehList = vehRes.data as DbMyVehicle[];
        setMyVehicles(vehList);
        if (vehList.length > 0) {
          const { data: vDocs } = await supabase
            .from('vehicle_documents')
            .select('id, vehicle_id, doc_type, storage_path, status, reviewer_note, created_at')
            .in('vehicle_id', vehList.map((v) => v.id))
            .order('created_at', { ascending: false });
          if (active && vDocs) {
            const grouped: Record<string, DbVehicleDoc[]> = {};
            const seen = new Set<string>();
            for (const vd of vDocs as DbVehicleDoc[]) {
              const key = `${vd.vehicle_id}:${vd.doc_type}`;
              if (seen.has(key)) continue;
              seen.add(key);
              if (!grouped[vd.vehicle_id]) grouped[vd.vehicle_id] = [];
              grouped[vd.vehicle_id].push(vd);
            }
            setMyVehicleDocs(grouped);
          }
        }
      }
    };

    void loadDbProfileData();

    const triggerRefresh = () => {
      if (active) void loadDbProfileData();
    };

    const channel = supabase
      .channel(`profile-live-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clients', filter: `id=eq.${user.id}` },
        triggerRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'kyc_documents', filter: `user_id=eq.${user.id}` },
        triggerRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vehicles', filter: `host_id=eq.${user.id}` },
        triggerRefresh
      )
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') triggerRefresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [user?.id, reloadTick, lastEventTick]);

  const dbDocStatuses = dbKycDocs.reduce<Record<string, string>>((acc, doc) => {
    acc[doc.doc_type] = doc.status;
    return acc;
  }, {});
  const dbDocNotes = dbKycDocs.reduce<Record<string, string | null>>((acc, doc) => {
    acc[doc.doc_type] = doc.reviewer_note ?? null;
    return acc;
  }, {});
  const dbDocFiles = dbKycDocs.reduce<Record<string, string>>((acc, doc) => {
    const rawName = doc.storage_path.split('/').pop() ?? doc.storage_path;
    const cleaned = rawName.replace(/^[a-z_]+-\d+-/, '');
    acc[doc.doc_type] = cleaned || rawName;
    return acc;
  }, {});
  const dbDocMetadata = dbKycDocs.reduce<Record<string, SelfieCaptureMetadata | null>>((acc, doc) => {
    acc[doc.doc_type] = (doc.metadata_json as SelfieCaptureMetadata | null | undefined) ?? null;
    return acc;
  }, {});
  const pendingDbDocs = dbKycDocs.filter((d) => d.status === 'pending_review');
  const rejectedDbDocs = dbKycDocs.filter((d) => d.status === 'rejected');

  const tabQuery = searchParams.get('tab');
  const docQuery = searchParams.get('doc');

  useEffect(() => {
    if (tabQuery === 'publicaciones' || tabQuery === 'carros' || tabQuery === 'datos' || tabQuery === 'identidad') {
      setActiveTab(tabQuery);
    }
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    const targetId = docQuery
      ? `doc-${docQuery}`
      : hash.startsWith('#doc-') || hash === '#nivel-1' || hash === '#nivel-2'
        ? hash.slice(1)
        : null;
    if (targetId) {
      setActiveTab('identidad');
      setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 250);
    }
  }, [tabQuery, docQuery, dbKycDocs.length]);

  const identityProgress = computeIdentityProgress(identity);

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
        <Navbar />
        <main className="flex-1 py-12">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6 animate-pulse">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#F1F5F9]" />
              <div className="space-y-2">
                <div className="h-6 w-48 rounded bg-[#F1F5F9]" />
                <div className="h-4 w-64 rounded bg-[#F1F5F9]" />
              </div>
            </div>
            <div className="h-24 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]" />
            <div className="h-64 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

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

  const handleResendVehicleDoc = async (
    vehicleId: string,
    docType: 'ownership_title' | 'rcv_policy'
  ) => {
    const key = `${vehicleId}:${docType}`;
    const file = kyvResendFiles[key];
    if (!file) return;
    setKyvResendBusy(key);
    setKyvToast(null);
    try {
      await uploadPrivateKyvDocument({
        userId: user.id,
        vehicleId,
        docType,
        file,
      });
      const supabase = createBrowserSupabaseClient();
      await supabase
        .from('vehicles')
        .update({ status: 'pending_review', updated_at: new Date().toISOString() })
        .eq('id', vehicleId)
        .eq('host_id', user.id);
      setKyvResendFiles((prev) => ({ ...prev, [key]: null }));
      setKyvToast('¡Documento vehicular reenviado con éxito! Quedó en revisión.');
      setReloadTick((t) => t + 1);
    } finally {
      setKyvResendBusy(null);
    }
  };

  const effectiveIdentityCompleted = [
    dbIdentityStatus === 'approved' ||
      dbDocStatuses['id_front'] === 'approved' ||
      dbDocStatuses['id_front'] === 'pending_review',
    dbIdentityStatus === 'approved' ||
      dbDocStatuses['selfie_with_id'] === 'approved' ||
      dbDocStatuses['selfie_with_id'] === 'pending_review',
    dbDrivingStatus === 'approved' ||
      ((dbDocStatuses['license_front'] === 'approved' ||
        dbDocStatuses['license_front'] === 'pending_review') &&
        (dbDocStatuses['license_back'] === 'approved' ||
          dbDocStatuses['license_back'] === 'pending_review')),
    dbDrivingStatus === 'approved' ||
      dbDocStatuses['medical_cert'] === 'approved' ||
      dbDocStatuses['medical_cert'] === 'pending_review',
  ].filter(Boolean).length;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setSavedNotice(false);

    if (currentFirstName.trim().length < 2 || currentLastName.trim().length < 2) {
      setProfileError('Ingresa tus nombres y apellidos.');
      return;
    }

    if (editBirthDate) {
      const age = calculateAgeFromIsoDate(editBirthDate);
      if (Number.isNaN(age) || age < 21) {
        setProfileError('Debes tener al menos 21 años para alquilar o publicar en RUEDALO.');
        return;
      }
    }

    await updateProfile({
      firstName: currentFirstName.trim(),
      lastName: currentLastName.trim(),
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
                    Nivel 1 (Identidad):{' '}
                    {dbIdentityStatus === 'approved'
                      ? 'Aprobado'
                      : dbIdentityStatus === 'rejected'
                        ? 'Requiere ajuste'
                        : dbIdentityStatus === 'pending_review'
                          ? 'En revisión'
                          : 'Pendiente'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Nivel 2 (Conducción):{' '}
                    {dbDrivingStatus === 'approved'
                      ? 'Aprobado'
                      : dbDrivingStatus === 'rejected'
                        ? 'Requiere ajuste'
                        : dbDrivingStatus === 'pending_review'
                          ? 'En revisión'
                          : 'Pendiente'}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                await signOut();
                router.push('/ingresar');
              }}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0F1E36] hover:bg-[#F8FAFC] inline-flex items-center justify-center gap-2 self-start md:self-auto transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </div>

          {/* Live DB Validation Status Banner (2 stages) */}
          {dbIdentityStatus === 'approved' && dbDrivingStatus === 'approved' && (
            <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[#0F1E36]">
                  ¡Felicidades! Validación completa (Nivel 1 y Nivel 2 aprobados).
                </p>
                <p className="text-xs text-[#475569] mt-0.5">
                  Ya estás habilitado tanto para publicar tus vehículos como para alquilar en RUEDALO.
                </p>
              </div>
            </div>
          )}

          {dbIdentityStatus === 'approved' && dbDrivingStatus !== 'approved' && (
            <div className="mt-6 rounded-xl border border-[#00B4D8]/40 bg-[#F0FDFA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#0086A8] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[#0F1E36]">
                    ¡Nivel 1 (Identidad) aprobado! Ya puedes publicar tu vehículo.
                  </p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Cuando desees alquilar un carro, completa la Etapa 2 (Licencia y Certificado médico) abajo.
                  </p>
                </div>
              </div>
              <Link
                href="/publicar"
                className="min-h-[38px] px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span>Publicar mi carro</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}

          {pendingDbDocs.length > 0 && (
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

          {(dbIdentityStatus === 'rejected' || dbDrivingStatus === 'rejected' || rejectedDbDocs.length > 0) && (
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
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${activeTab === 'identidad'
                ? 'bg-[#0F1E36] text-white'
                : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
                }`}
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>
                Validación de identidad ({effectiveIdentityCompleted}/
                {identityProgress.total})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'publicaciones'}
              onClick={() => setActiveTab('publicaciones')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${activeTab === 'publicaciones'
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
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${activeTab === 'carros'
                ? 'bg-[#0F1E36] text-white'
                : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
                }`}
            >
              <Car className="w-4 h-4" aria-hidden="true" />
              <span>Validación de carros ({myVehicles.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'datos'}
              onClick={() => setActiveTab('datos')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${activeTab === 'datos'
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
                dbClient={dbClient}
                dbIdentityStatus={dbIdentityStatus}
                dbDrivingStatus={dbDrivingStatus}
                dbDocStatuses={dbDocStatuses}
                dbDocNotes={dbDocNotes}
                dbDocFiles={dbDocFiles}
                dbDocMetadata={dbDocMetadata}
                onDocumentUploaded={() => setReloadTick((t) => t + 1)}
                onSubmitDocument={submitIdentityDocument}
                onSubmitSelfie={submitIdentitySelfie}
                onSubmitLicense={submitDriverLicense}
                onSubmitMedicalCert={submitMedicalCert}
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

                {kyvToast && (
                  <div className="rounded-xl border border-[#00B4D8]/40 bg-[#F0FDFA] p-3.5 text-xs font-semibold text-[#0086A8]">
                    {kyvToast}
                  </div>
                )}

                {myVehicles.length === 0 ? (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                    Aún no has publicado ningún vehículo.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myVehicles.map((veh) => {
                      const sortedPhotos = [...(veh.vehicle_photos ?? [])].sort((a, b) =>
                        a.is_cover === b.is_cover
                          ? a.sort_order - b.sort_order
                          : a.is_cover
                            ? -1
                            : 1
                      );
                      const coverUrl = sortedPhotos[0]
                        ? resolveVehiclePhotoUrl(
                            sortedPhotos[0].public_url,
                            sortedPhotos[0].object_key
                          )
                        : null;
                      return (
                      <div
                        key={veh.id}
                        className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="relative w-16 h-12 rounded-lg overflow-hidden bg-[#F1F5F9] border border-[#E2E8F0] shrink-0">
                              {coverUrl ? (
                                <Image
                                  src={coverUrl}
                                  alt={`${veh.make} ${veh.model}`}
                                  fill
                                  unoptimized
                                  sizes="64px"
                                  className="object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[#94A3B8]">
                                  <Car className="w-4 h-4" aria-hidden="true" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#0F1E36] truncate">
                                {veh.make} {veh.model} ({veh.year})
                              </p>
                              <p className="text-xs text-[#64748B] mt-0.5">
                                Placa: {veh.plate} · {veh.city} ·{' '}
                                {veh.daily_rate_usd > 0
                                  ? `$${veh.daily_rate_usd}/día`
                                  : 'Tarifa por asignar'}
                                {' · '}
                                {sortedPhotos.length} foto(s)
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${veh.status === 'approved'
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

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingVehicle(veh)}
                            className="min-h-[34px] px-3.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F1E36] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#2B4C7E]" aria-hidden="true" />
                            <span>Editar vehículo y fotos</span>
                          </button>
                          {veh.status === 'approved' && (
                            <button
                              type="button"
                              disabled={vehicleActionBusyId === veh.id}
                              onClick={() => void handleVehicleStatusChange(veh.id, 'paused')}
                              className="min-h-[34px] px-3.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F1E36] text-xs font-semibold transition-colors disabled:opacity-50"
                            >
                              {vehicleActionBusyId === veh.id ? 'Pausando...' : 'Pausar publicación'}
                            </button>
                          )}
                          {veh.status === 'paused' && (
                            <button
                              type="button"
                              disabled={vehicleActionBusyId === veh.id}
                              onClick={() => void handleVehicleStatusChange(veh.id, 'approved')}
                              className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold transition-colors disabled:opacity-50"
                            >
                              {vehicleActionBusyId === veh.id ? 'Reactivando...' : 'Reactivar publicación'}
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'carros' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                      Detalle de validaciones de vehículos (KYV)
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Consulta el estado de cada recaudo, responde contraofertas de tarifa y reenvía documentos observados.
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

                {kyvToast && (
                  <div className="rounded-xl border border-[#00B4D8]/40 bg-[#F0FDFA] p-3.5 text-xs font-semibold text-[#0086A8]">
                    {kyvToast}
                  </div>
                )}

                {myVehicles.length === 0 ? (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                    Aún no has enviado vehículos a validación.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {myVehicles.map((veh) => {
                      const docs = myVehicleDocs[veh.id] ?? [];
                      return (
                        <div
                          key={veh.id}
                          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                            <div>
                              <h3 className="font-display text-base font-bold text-[#0F1E36]">
                                {veh.make} {veh.model} ({veh.year})
                              </h3>
                              <p className="text-xs text-[#64748B]">
                                Placa: {veh.plate} · {veh.city} · Tarifa actual: ${veh.daily_rate_usd}/24h
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                              <button
                                type="button"
                                onClick={() => setEditingVehicle(veh)}
                                className="min-h-[32px] px-3 py-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#0F1E36] text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#2B4C7E]" aria-hidden="true" />
                                <span>Editar y fotos ({veh.vehicle_photos?.length ?? 0})</span>
                              </button>
                              <span
                                className={`text-xs font-semibold px-3 py-1 rounded-full ${veh.status === 'approved'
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
                                    ? 'Contraoferta recibida'
                                    : veh.status === 'paused'
                                      ? 'Pausado'
                                      : veh.status === 'rejected'
                                        ? 'Requiere corrección'
                                        : 'En revisión (máx. 24h)'}
                              </span>
                            </div>
                          </div>

                          {veh.status === 'price_pending_host' && (
                            <div className="rounded-xl border border-[#00B4D8]/40 bg-[#F0FDFA] p-4 space-y-2.5">
                              <p className="text-xs text-[#0F1E36]">
                                <strong>Contraoferta de tarifa por 24h:</strong>{' '}
                                <strong>${veh.daily_rate_usd}/día</strong>. Puedes aceptarla para publicar de inmediato o enviar tu contraoferta.
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={vehicleActionBusyId === veh.id}
                                  onClick={() => void handleVehicleStatusChange(veh.id, 'approved')}
                                  className="min-h-[36px] px-4 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold transition-colors disabled:opacity-50"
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
                                  className="w-40 min-h-[36px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F1E36]"
                                />
                                <button
                                  type="button"
                                  disabled={vehicleActionBusyId === veh.id || Number(counterOfferInputs[veh.id] ?? 0) < 10}
                                  onClick={() => void handleHostCounterOffer(veh.id)}
                                  className="min-h-[36px] px-4 py-1.5 rounded-lg border border-[#2B4C7E] bg-white hover:bg-[#F8FAFC] text-[#2B4C7E] text-xs font-semibold transition-colors disabled:opacity-50"
                                >
                                  Contraofertar
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[#64748B]">
                              Documentos enviados del vehículo
                            </p>
                            {docs.length === 0 ? (
                              <p className="text-xs text-[#64748B]">
                                Sin documentos registrados todavía.
                              </p>
                            ) : (
                              <ul className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl">
                                {docs.map((doc) => {
                                  const key = `${veh.id}:${doc.doc_type}`;
                                  const isRejected = doc.status === 'rejected';
                                  const isApproved = doc.status === 'approved';
                                  const resendFile = kyvResendFiles[key] ?? null;

                                  return (
                                    <li key={doc.id} className="p-3.5 space-y-2">
                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div className="min-w-0">
                                          <p className="text-xs font-semibold text-[#0F1E36]">
                                            {getDocTypeLabel(doc.doc_type)}
                                          </p>
                                          <p className="text-[11px] text-[#64748B] truncate">
                                            {doc.storage_path.split('/').pop()}
                                          </p>
                                        </div>
                                        <span
                                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 self-start sm:self-auto ${isApproved
                                            ? 'bg-[#E6F9FD] text-[#0086A8]'
                                            : isRejected
                                              ? 'bg-red-50 text-red-700'
                                              : 'bg-[#F1F5F9] text-[#475569]'
                                            }`}
                                        >
                                          {isApproved
                                            ? 'Aprobado'
                                            : isRejected
                                              ? 'Actualización pedida'
                                              : 'En revisión'}
                                        </span>
                                      </div>

                                      {isRejected && (
                                        <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
                                          <p className="text-xs text-red-700">
                                            <strong>Observación:</strong>{' '}
                                            {doc.reviewer_note || veh.kyv_rejection_reason || 'Por favor sube un documento legible.'}
                                          </p>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <label className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#0F1E36] inline-flex items-center gap-1.5 cursor-pointer">
                                              <Upload className="w-3.5 h-3.5 text-[#2B4C7E]" aria-hidden="true" />
                                              <span>
                                                {resendFile ? resendFile.name : 'Seleccionar nuevo archivo'}
                                              </span>
                                              <input
                                                type="file"
                                                accept="image/*,.pdf"
                                                className="sr-only"
                                                onChange={(e) =>
                                                  setKyvResendFiles((prev) => ({
                                                    ...prev,
                                                    [key]: e.target.files?.[0] ?? null,
                                                  }))
                                                }
                                              />
                                            </label>
                                            <button
                                              type="button"
                                              disabled={!resendFile || kyvResendBusy === key}
                                              onClick={() =>
                                                void handleResendVehicleDoc(
                                                  veh.id,
                                                  doc.doc_type as 'ownership_title' | 'rcv_policy'
                                                )
                                              }
                                              className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold disabled:opacity-50"
                                            >
                                              {kyvResendBusy === key ? 'Enviando...' : 'Reenviar documento'}
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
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
                    Estos datos se usan para prellenar tus reservas y publicaciones.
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
                    <CheckCircle2 className="w-4 h-4 text-[#0086A8]" aria-hidden="true" />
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

            {activeTab === 'datos' && (
              <div className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0F1E36] flex items-center gap-2">
                      <Wallet className="w-5 h-5 text-[#0086A8]" aria-hidden="true" />
                      <span>Método de cobro para anfitrión</span>
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Selecciona uno de los métodos aceptados por RUEDALO y carga tus datos para
                      recibir las liquidaciones automáticas al finalizar cada viaje.
                    </p>
                  </div>
                  {savedPayoutMethod && (
                    <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                      Configurado: {savedPayoutMethod.method_name}
                    </span>
                  )}
                </div>

                {savedPayoutMethod && (
                  <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-1.5 text-xs">
                    <p className="font-semibold text-[#0F1E36]">
                      Cuenta receptora guardada ({savedPayoutMethod.method_name})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {(savedPayoutMethod.fields ?? []).map((f, idx) => (
                        <p key={idx} className="text-[#475569] break-all">
                          <span className="font-semibold text-[#0F1E36]">{f.label}:</span>{' '}
                          {f.value}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {enabledPaymentOptions.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                    No hay métodos de pago habilitados actualmente por el administrador.
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setPayoutError(null);
                      setPayoutSavedNotice(false);
                      if (!selectedPayoutMethodName) {
                        setPayoutError('Selecciona un método de pago habilitado.');
                        return;
                      }
                      const cleanedFields = payoutCustomFields
                        .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
                        .filter((f) => f.label.length > 0 || f.value.length > 0);
                      if (cleanedFields.length === 0) {
                        setPayoutError('Agrega al menos un campo con título y dato de tu cuenta.');
                        return;
                      }
                      const incomplete = cleanedFields.find(
                        (f) => f.label.length < 2 || f.value.length < 2
                      );
                      if (incomplete) {
                        setPayoutError(
                          'Cada campo debe tener título (ej. Correo, Banco, Titular) y su contenido completo.'
                        );
                        return;
                      }

                      setPayoutSaving(true);
                      try {
                        const matchedAdmin = systemPaymentMethods.find(
                          (m) =>
                            m.name.trim().toLowerCase() ===
                            selectedPayoutMethodName.trim().toLowerCase()
                        );
                        const payload: HostPayoutMethodConfig = {
                          ...(matchedAdmin ? { payment_method_id: matchedAdmin.id } : {}),
                          method_name: selectedPayoutMethodName,
                          fields: cleanedFields,
                          updated_at: new Date().toISOString(),
                        };
                        const supabase = createBrowserSupabaseClient();
                        const { error } = await supabase
                          .from('clients')
                          .update({ payout_method_json: payload })
                          .eq('id', user.id);
                        if (error) throw error;
                        setSavedPayoutMethod(payload);
                        setPayoutCustomFields(cleanedFields);
                        setPayoutSavedNotice(true);
                      } catch (err) {
                        setPayoutError(
                          err instanceof Error
                            ? err.message
                            : 'No se pudo guardar tu método de cobro.'
                        );
                      } finally {
                        setPayoutSaving(false);
                      }
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="host-payout-method-select"
                        className="block text-xs font-medium text-[#0F1E36]"
                      >
                        Tipo de método habilitado por RUEDALO
                      </label>
                      <select
                        id="host-payout-method-select"
                        value={selectedPayoutMethodName}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setSelectedPayoutMethodName(nextName);
                          setPayoutSavedNotice(false);
                          setPayoutError(null);
                          if (
                            savedPayoutMethod?.method_name &&
                            savedPayoutMethod.method_name.trim().toLowerCase() ===
                              nextName.trim().toLowerCase() &&
                            (savedPayoutMethod.fields?.length ?? 0) > 0
                          ) {
                            setPayoutCustomFields(
                              savedPayoutMethod.fields.map((f) => ({
                                label: f.label,
                                value: f.value,
                              }))
                            );
                          } else {
                            setPayoutCustomFields(
                              getDefaultHostFieldsForMethod(nextName, systemPaymentMethods)
                            );
                          }
                        }}
                        className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                      >
                        {enabledPaymentOptions.map((methodName) => (
                          <option key={methodName} value={methodName}>
                            {methodName}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        Solo se muestran los métodos habilitados por el administrador. Personaliza o
                        agrega los campos de tu cuenta abajo.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#0F1E36]">
                          Datos de tu cuenta receptora ({selectedPayoutMethodName})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPayoutCustomFields((prev) => [...prev, { label: '', value: '' }])
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F1F5F9] hover:bg-[#E2E8F0] text-xs font-semibold text-[#0F1E36] transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Agregar campo</span>
                        </button>
                      </div>

                      {payoutCustomFields.map((field, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <input
                            type="text"
                            required
                            value={field.label}
                            onChange={(e) => {
                              setPayoutCustomFields((prev) =>
                                prev.map((f, i) =>
                                  i === idx ? { ...f, label: e.target.value } : f
                                )
                              );
                              setPayoutSavedNotice(false);
                            }}
                            placeholder="Título (ej. Correo, Banco, Titular)"
                            className="sm:col-span-5 min-h-[42px] rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F1E36] focus:outline-none focus:border-[#2B4C7E]"
                          />
                          <input
                            type="text"
                            required
                            value={field.value}
                            onChange={(e) => {
                              setPayoutCustomFields((prev) =>
                                prev.map((f, i) =>
                                  i === idx ? { ...f, value: e.target.value } : f
                                )
                              );
                              setPayoutSavedNotice(false);
                            }}
                            placeholder="Tu dato (ej. micorreo@gmail.com)"
                            className="sm:col-span-6 min-h-[42px] rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F1E36] focus:outline-none focus:border-[#2B4C7E]"
                          />
                          {payoutCustomFields.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayoutCustomFields((prev) => prev.filter((_, i) => i !== idx));
                                setPayoutSavedNotice(false);
                              }}
                              aria-label="Eliminar campo"
                              className="sm:col-span-1 min-h-[38px] text-[#94A3B8] hover:text-red-600 flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {payoutError && (
                      <div
                        role="alert"
                        className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700"
                      >
                        {payoutError}
                      </div>
                    )}

                    {payoutSavedNotice && (
                      <div
                        role="status"
                        className="rounded-xl bg-[#F0FDFA] border border-[#00B4D8]/40 px-4 py-3 text-xs font-medium text-[#0F1E36] flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#0086A8]" aria-hidden="true" />
                        <span>
                          Método de cobro guardado. Finanzas utilizará estos datos cuando finalices
                          tus viajes.
                        </span>
                      </div>
                    )}

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={payoutSaving}
                        className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] disabled:opacity-60 text-[#0F1E36] text-sm font-semibold transition-colors"
                      >
                        {payoutSaving ? 'Guardando...' : 'Guardar método de cobro'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {editingVehicle && (
        <VehicleEditModal
          vehicle={editingVehicle}
          hostId={user.id}
          onClose={() => setEditingVehicle(null)}
          onSaved={(msg) => {
            setEditingVehicle(null);
            setKyvToast(msg);
            setReloadTick((t) => t + 1);
          }}
        />
      )}

      <Footer />
    </div>
  );
}
