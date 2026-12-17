'use client';

import { useEffect, useState } from 'react';
import {
  Phone,
  MessageSquare,
  Send,
  ShieldCheck,
  CheckCircle2,
  Gauge,
  Fuel,
  FileText,
  ZoomIn,
  Camera,
  Clock,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import CameraCaptureInput from '@/components/CameraCaptureInput';
import ImageLightbox, { type LightboxImageItem } from '@/components/ImageLightbox';
import { useNotifications } from '@/components/NotificationsProvider';

interface DbBookingRow {
  id: string;
  booking_code: string;
  vehicle_id: string;
  guest_id: string;
  host_id: string;
  status: string;
  total_payable_usd: number;
  days_count: number;
  created_at: string;
}

interface CounterpartInfo {
  full_name: string;
  phone_whatsapp: string | null;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

interface InspectionRow {
  id: string;
  inspection_type: 'check_in' | 'check_out';
  odometer_km: number;
  fuel_level_eighths: number;
  notes: string | null;
  photos_json: { angle: string; storage_path: string }[];
  confirmed_by_host_at: string | null;
  confirmed_by_guest_at: string | null;
}

const REQUIRED_ANGLES = [
  { key: 'dashboard_fuel', label: 'Tablero encendido (tanque full)' },
  { key: 'bodywork', label: 'Carrocería exterior' },
  { key: 'interior', label: 'Interior y asientos' },
  { key: 'trunk', label: 'Baúl / maletero' },
] as const;

const ANGLE_LABEL_MAP: Record<string, string> = {
  dashboard_fuel: 'Tablero encendido (combustible)',
  bodywork: 'Carrocería exterior',
  interior: 'Interior y asientos',
  trunk: 'Baúl / maletero',
};

function InspectionEvidenceCard({
  title,
  inspection,
  previousInspection,
  onOpenLightbox,
}: {
  title: string;
  inspection: InspectionRow;
  previousInspection?: InspectionRow | null;
  onOpenLightbox: (images: LightboxImageItem[], initialIndex: number) => void;
}) {
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loadingPhotos, setLoadingPhotos] = useState(true);

  const photosList = Array.isArray(inspection.photos_json) ? inspection.photos_json : [];
  const pathsKey = photosList.map((p) => p.storage_path).join('|');

  useEffect(() => {
    let active = true;
    const paths = photosList.map((p) => p.storage_path).filter(Boolean);
    if (paths.length === 0) {
      setLoadingPhotos(false);
      return;
    }

    setLoadingPhotos(true);
    const supabase = createBrowserSupabaseClient();
    void supabase.storage
      .from('trip-inspections')
      .createSignedUrls(paths, 3600)
      .then(({ data }) => {
        if (!active) return;
        const map: Record<string, string> = {};
        for (const item of data ?? []) {
          if (item.path && item.signedUrl) {
            map[item.path] = item.signedUrl;
          }
        }
        setSignedUrls(map);
        setLoadingPhotos(false);
      })
      .catch(() => {
        if (active) setLoadingPhotos(false);
      });

    return () => {
      active = false;
    };
  }, [inspection.id, pathsKey]);

  const kmDelta =
    previousInspection != null
      ? inspection.odometer_km - previousInspection.odometer_km
      : null;

  const lightboxGallery: LightboxImageItem[] = photosList
    .filter((p) => Boolean(signedUrls[p.storage_path]))
    .map((p) => ({
      src: signedUrls[p.storage_path],
      alt: ANGLE_LABEL_MAP[p.angle] ?? p.angle,
      caption: `${title} · ${ANGLE_LABEL_MAP[p.angle] ?? p.angle}`,
    }));

  const fuelEighths = Math.max(0, Math.min(8, Number(inspection.fuel_level_eighths) || 0));

  return (
    <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E2E8F0]">
        <p className="text-xs font-bold text-[#0F1E36]">{title}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span
            className={`px-2 py-0.5 rounded-full font-semibold ${
              inspection.confirmed_by_host_at
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            Anfitrión: {inspection.confirmed_by_host_at ? 'Confirmado' : 'Pendiente'}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-semibold ${
              inspection.confirmed_by_guest_at
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            Conductor: {inspection.confirmed_by_guest_at ? 'Confirmado' : 'Pendiente'}
          </span>
        </div>
      </div>

      {/* Telemetry metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
            <Gauge className="w-3.5 h-3.5 text-[#2B4C7E]" aria-hidden="true" />
            <span>Odómetro registrado</span>
          </div>
          <p className="mt-1 text-base font-bold text-[#0F1E36] tabular-nums">
            {inspection.odometer_km.toLocaleString('es-VE')} km
          </p>
          {kmDelta !== null && (
            <p className="mt-0.5 text-[11px] font-medium text-[#0086A8] tabular-nums">
              {kmDelta >= 0
                ? `+${kmDelta.toLocaleString('es-VE')} km recorridos en este viaje`
                : `Diferencia vs entrega: ${kmDelta.toLocaleString('es-VE')} km`}
            </p>
          )}
        </div>

        <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <Fuel className="w-3.5 h-3.5 text-[#2B4C7E]" aria-hidden="true" />
              <span>Nivel de combustible</span>
            </span>
            <span className="font-bold text-[#0F1E36] tabular-nums">
              {fuelEighths}/8 {fuelEighths === 8 ? '(Full)' : ''}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-8 gap-1" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className={`h-2.5 rounded-sm ${
                  idx < fuelEighths ? 'bg-[#00B4D8]' : 'bg-[#E2E8F0]'
                }`}
              />
            ))}
          </div>
          {previousInspection != null &&
            previousInspection.fuel_level_eighths !== inspection.fuel_level_eighths && (
              <p className="mt-1 text-[11px] text-amber-700 font-medium">
                Entrega inicial: {previousInspection.fuel_level_eighths}/8
              </p>
            )}
        </div>
      </div>

      {/* Observations / notes */}
      <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3 text-xs">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
          <FileText className="w-3.5 h-3.5 text-[#2B4C7E]" aria-hidden="true" />
          <span>Observaciones registradas</span>
        </p>
        <p className="mt-1 text-[#0F1E36] leading-relaxed">
          {inspection.notes && inspection.notes.trim().length > 0
            ? inspection.notes
            : 'Sin observaciones adicionales registradas.'}
        </p>
      </div>

      {/* Captured camera evidence photos */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-[#0F1E36] inline-flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-[#0086A8]" aria-hidden="true" />
            <span>Evidencia fotográfica capturada en vivo ({photosList.length})</span>
          </p>
          <span className="text-[11px] text-[#64748B]">
            Haz clic en cualquier foto para ampliar con zoom
          </span>
        </div>

        {loadingPhotos ? (
          <div className="grid grid-cols-2 gap-2.5">
            {Array.from({ length: Math.max(4, photosList.length) }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[4/3] rounded-lg bg-[#E2E8F0] animate-pulse"
              />
            ))}
          </div>
        ) : photosList.length === 0 ? (
          <p className="text-xs text-[#64748B]">No se registraron fotografías.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {photosList.map((photo) => {
              const url = signedUrls[photo.storage_path];
              const label = ANGLE_LABEL_MAP[photo.angle] ?? photo.angle;
              const galleryIdx = lightboxGallery.findIndex((item) => item.src === url);
              return (
                <div
                  key={`${photo.angle}-${photo.storage_path}`}
                  className="rounded-lg border border-[#E2E8F0] overflow-hidden bg-[#F8FAFC]"
                >
                  {url ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLightbox(lightboxGallery, galleryIdx >= 0 ? galleryIdx : 0)
                      }
                      className="group relative block w-full aspect-[4/3] overflow-hidden cursor-zoom-in"
                      aria-label={`Ampliar ${label}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={label}
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                        <span className="px-2 py-1 rounded-full bg-black/70 text-white text-[11px] font-semibold inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Ampliar</span>
                        </span>
                      </span>
                    </button>
                  ) : (
                    <div className="aspect-[4/3] flex items-center justify-center text-[11px] text-[#94A3B8] px-2 text-center">
                      No se pudo cargar esta foto
                    </div>
                  )}
                  <p className="px-2.5 py-1.5 text-[11px] font-medium text-[#0F1E36] truncate border-t border-[#E2E8F0] bg-white">
                    {label}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TripExecutionPanel({ userId }: { userId: string }) {
  const { lastEventTick } = useNotifications();
  const [bookings, setBookings] = useState<DbBookingRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [counterpart, setCounterpart] = useState<CounterpartInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [inspections, setInspections] = useState<InspectionRow[]>([]);

  const [odometer, setOdometer] = useState('');
  const [fuelEighths, setFuelEighths] = useState('8');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    images: LightboxImageItem[];
    initialIndex: number;
  } | null>(null);

  const loadBookings = async () => {
    const supabase = createBrowserSupabaseClient();
    const { data } = await supabase
      .from('bookings')
      .select('id, booking_code, vehicle_id, guest_id, host_id, status, total_payable_usd, days_count, created_at')
      .or(`guest_id.eq.${userId},host_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    const list = (data ?? []) as DbBookingRow[];
    setBookings(list);
    if (!selectedId && list.length > 0) {
      setSelectedId(list[0].id);
    }
  };

  useEffect(() => {
    let active = true;
    const supabase = createBrowserSupabaseClient();

    const syncBookings = async () => {
      if (!active) return;
      await loadBookings();
    };

    void syncBookings();

    const channel = supabase
      .channel(`user-bookings-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings', filter: `guest_id=eq.${userId}` },
        () => void syncBookings()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings', filter: `host_id=eq.${userId}` },
        () => void syncBookings()
      )
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncBookings();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [userId, lastEventTick]);

  const activeBooking = bookings.find((b) => b.id === selectedId) ?? null;
  const isHost = activeBooking ? activeBooking.host_id === userId : false;
  const [detailsTick, setDetailsTick] = useState(0);

  const isPaidAndOpen = activeBooking
    ? ['confirmed', 'in_progress', 'completed', 'closed', 'disputed'].includes(activeBooking.status)
    : false;

  useEffect(() => {
    if (!activeBooking) return;
    let active = true;
    const supabase = createBrowserSupabaseClient();

    const loadDetails = async () => {
      const [msgRes, inspRes, cpRes] = await Promise.all([
        supabase
          .from('messages')
          .select('id, sender_id, body, created_at')
          .eq('booking_id', activeBooking.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('booking_inspections')
          .select('*')
          .eq('booking_id', activeBooking.id),
        isPaidAndOpen
          ? supabase.rpc('get_booking_counterpart_contact', {
              p_booking_id: activeBooking.id,
            })
          : Promise.resolve({ data: null }),
      ]);

      if (!active) return;
      if (msgRes.data) setMessages(msgRes.data as ChatMessage[]);
      if (inspRes.data) setInspections(inspRes.data as InspectionRow[]);
      const cpRow = Array.isArray(cpRes.data) ? cpRes.data[0] : cpRes.data;
      if (cpRow) setCounterpart(cpRow as CounterpartInfo);
      else setCounterpart(null);
    };

    void loadDetails();

    const channel = supabase
      .channel(`booking-chat-${activeBooking.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `booking_id=eq.${activeBooking.id}`,
        },
        () => {
          void loadDetails();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'booking_inspections',
          filter: `booking_id=eq.${activeBooking.id}`,
        },
        () => {
          void loadDetails();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [activeBooking?.id, activeBooking?.status, isHost, isPaidAndOpen, detailsTick]);

  if (bookings.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-16 text-center">
        <h2 className="font-display text-lg font-bold text-[#0F1E36]">
          Todavía no tienes reservas registradas
        </h2>
        <p className="mt-2 text-sm text-[#64748B] max-w-md mx-auto">
          Explora la flota disponible, selecciona tus fechas y reserva con pago protegido en minutos.
        </p>
        <a
          href="/explorar"
          className="mt-6 min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F1E36] text-white text-sm font-semibold hover:bg-[#2B4C7E] transition-colors inline-flex items-center gap-2"
        >
          Explorar vehículos →
        </a>
      </div>
    );
  }

  const checkInRow = inspections.find((i) => i.inspection_type === 'check_in');
  const checkOutRow = inspections.find((i) => i.inspection_type === 'check_out');

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBooking || !chatDraft.trim()) return;
    const supabase = createBrowserSupabaseClient();
    const { data } = await supabase
      .from('messages')
      .insert({
        booking_id: activeBooking.id,
        sender_id: userId,
        body: chatDraft.trim(),
      })
      .select('id, sender_id, body, created_at')
      .single();

    if (data) {
      setMessages((prev) => [...prev, data as ChatMessage]);
    }
    setChatDraft('');
  };

  const handlePublishInspection = async (kind: 'check_in' | 'check_out') => {
    if (!activeBooking) return;
    setFormNotice(null);
    const odo = Number(odometer);
    if (odometer.trim() === '' || !Number.isInteger(odo) || odo < 0) {
      setFormNotice('Ingresa el kilometraje entero actual del tablero (0 o mayor).');
      return;
    }
    const missing = REQUIRED_ANGLES.find((a) => !photos[a.key]);
    if (missing) {
      setFormNotice(`Falta capturar con cámara: ${missing.label}`);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    const now = new Date().toISOString();
    const photosArr = REQUIRED_ANGLES.map((a) => ({
      angle: a.key,
      storage_path: photos[a.key],
    }));

    const { error } = await supabase.from('booking_inspections').insert({
      booking_id: activeBooking.id,
      inspection_type: kind,
      odometer_km: odo,
      fuel_level_eighths: Number(fuelEighths),
      notes: notes.trim() || null,
      photos_json: photosArr,
      confirmed_by_host_at: kind === 'check_in' ? now : null,
      confirmed_by_guest_at: kind === 'check_out' ? now : null,
    });

    if (error) {
      setFormNotice(error.message);
      return;
    }

    setOdometer('');
    setNotes('');
    setPhotos({});
    setFormNotice(
      kind === 'check_in'
        ? 'Formulario de entrega publicado. Esperando aceptación del conductor.'
        : 'Formulario de devolución publicado. Esperando aceptación del anfitrión.'
    );
    await loadBookings();
    setDetailsTick((t) => t + 1);
  };

  const handleAcceptInspection = async (
    inspection: InspectionRow,
    kind: 'check_in' | 'check_out'
  ) => {
    if (!activeBooking) return;
    setFormNotice(null);
    const supabase = createBrowserSupabaseClient();
    const now = new Date().toISOString();

    const { error: inspErr } = await supabase
      .from('booking_inspections')
      .update(
        kind === 'check_in'
          ? { confirmed_by_guest_at: now }
          : { confirmed_by_host_at: now }
      )
      .eq('id', inspection.id);

    if (inspErr) {
      setFormNotice(inspErr.message);
      return;
    }

    const { error: bkErr } = await supabase
      .from('bookings')
      .update({
        status: kind === 'check_in' ? 'in_progress' : 'completed',
        updated_at: now,
      })
      .eq('id', activeBooking.id);

    if (bkErr) {
      setFormNotice(bkErr.message);
      return;
    }

    await loadBookings();
    setDetailsTick((t) => t + 1);
  };

  return (
    <section className="mt-10 space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[#0F1E36]">
          Gestión en vivo de reservas, chat y entrega (PostgreSQL)
        </h2>
        <p className="text-xs text-[#64748B] mt-1">
          Al validarse el pago, se comparte el contacto de la contraparte, se habilita el chat y los formularios con cámara web.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {bookings.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => {
              setSelectedId(b.id);
              setOdometer('');
              setFuelEighths('8');
              setNotes('');
              setPhotos({});
              setFormNotice(null);
              setChatDraft('');
            }}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
              selectedId === b.id
                ? 'bg-[#0F1E36] text-white border-[#0F1E36]'
                : 'bg-white text-[#0F1E36] border-[#CBD5E1] hover:bg-[#F8FAFC]'
            }`}
          >
            {b.booking_code} · {b.host_id === userId ? 'Anfitrión' : 'Conductor'} ({b.status})
          </button>
        ))}
      </div>

      {activeBooking && !isPaidAndOpen && (
        <div
          className={`rounded-xl border p-4 text-xs ${
            ['cancelled', 'rejected', 'expired'].includes(activeBooking.status)
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          <strong>Reserva {activeBooking.booking_code}:</strong>{' '}
          {activeBooking.status === 'cancelled'
            ? 'Esta reserva fue cancelada.'
            : activeBooking.status === 'rejected'
              ? 'Esta reserva fue rechazada.'
              : activeBooking.status === 'expired'
                ? 'Esta reserva expiró sin validación de pago.'
                : 'Pago en validación administrativa (máximo 6 horas hábiles). Al aprobarse se mostrará el contacto y se abrirán el chat y la entrega.'}
        </div>
      )}

      {activeBooking && isPaidAndOpen && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Contact + Chat Box */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0086A8]">
                <Phone className="w-4 h-4" aria-hidden="true" />
                <span>Contacto de tu contraparte</span>
              </div>
              <p className="text-sm font-bold text-[#0F1E36]">
                {counterpart?.full_name ?? 'Contraparte verificada'}
              </p>
              <p className="text-xs font-mono text-[#2B4C7E]">
                WhatsApp / Teléfono: {counterpart?.phone_whatsapp || 'Por registrar'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden flex flex-col h-[360px]">
              <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center gap-2 text-xs font-semibold text-[#0F1E36]">
                <MessageSquare className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>Chat de coordinación · {activeBooking.booking_code}</span>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 text-xs">
                {messages.length === 0 ? (
                  <p className="text-[#94A3B8] text-center py-6">
                    Inicia la conversación para coordinar punto y hora de entrega.
                  </p>
                ) : (
                  messages.map((m) => {
                    const mine = m.sender_id === userId;
                    return (
                      <div
                        key={m.id}
                        className={`max-w-[85%] rounded-xl px-3 py-2 ${
                          mine
                            ? 'ml-auto bg-[#0F1E36] text-white'
                            : 'mr-auto bg-[#F1F5F9] text-[#0F1E36]'
                        }`}
                      >
                        {m.body}
                      </div>
                    );
                  })
                )}
              </div>
              <form
                onSubmit={handleSendChat}
                className="p-3 border-t border-[#E2E8F0] flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Escribe un mensaje..."
                  className="flex-1 min-h-[38px] px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#00B4D8] text-[#0F1E36] text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enviar</span>
                </button>
              </form>
            </div>
          </div>

          {/* Check-in (Host publishes, Guest accepts) & Check-out (Guest publishes, Host accepts) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-[#0F1E36]">
                    {activeBooking.status === 'confirmed'
                      ? 'Paso 1: Liberación / Entrega del vehículo'
                      : activeBooking.status === 'in_progress'
                        ? 'Paso 2: Devolución del vehículo'
                        : 'Viaje completado'}
                  </h3>
                </div>
                <span className="text-xs font-mono text-[#64748B]">
                  {activeBooking.status}
                </span>
              </div>

              {activeBooking.status === 'confirmed' && isHost && !checkInRow && (
                <div className="space-y-3">
                  <p className="text-xs text-[#64748B]">
                    Como <strong>Anfitrión</strong>, registra el odómetro, nivel de combustible y toma las fotos obligatorias con cámara web para liberar el servicio.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="number"
                      value={odometer}
                      onChange={(e) => setOdometer(e.target.value)}
                      placeholder="Odómetro actual (km)"
                      className="min-h-[40px] px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
                    />
                    <select
                      value={fuelEighths}
                      onChange={(e) => setFuelEighths(e.target.value)}
                      className="min-h-[40px] px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="8">Combustible: 8/8 (Full)</option>
                      <option value="6">Combustible: 6/8</option>
                      <option value="4">Combustible: 4/8</option>
                      <option value="2">Combustible: 2/8</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {REQUIRED_ANGLES.map((a) => (
                      <CameraCaptureInput
                        key={a.key}
                        label={a.label}
                        angle={a.key}
                        userId={userId}
                        bookingId={activeBooking.id}
                        kind="check_in"
                        capturedPath={photos[a.key]}
                        onCaptured={(path) =>
                          setPhotos((prev) => ({ ...prev, [a.key]: path }))
                        }
                      />
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Observaciones de entrega (opcional)"
                    className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
                  />
                  {formNotice && <p className="text-xs text-[#B45309]">{formNotice}</p>}
                  <button
                    type="button"
                    onClick={() => void handlePublishInspection('check_in')}
                    className="min-h-[42px] px-5 py-2 rounded-lg bg-[#00B4D8] text-[#0F1E36] text-xs font-semibold"
                  >
                    Publicar formulario de entrega
                  </button>
                </div>
              )}

              {activeBooking.status === 'confirmed' && !isHost && !checkInRow && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-900">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Esperando acta de entrega del Anfitrión</p>
                    <p className="mt-1 text-amber-800 leading-relaxed">
                      Cuando el anfitrión suba el odómetro, nivel de combustible, observaciones y
                      las 4 fotografías tomadas en vivo, aparecerán aquí para que las revises
                      detalladamente antes de aceptar la entrega conforme.
                    </p>
                  </div>
                </div>
              )}

              {activeBooking.status === 'confirmed' && checkInRow && (
                <div className="space-y-3">
                  <InspectionEvidenceCard
                    title="Acta de entrega publicada por el Anfitrión"
                    inspection={checkInRow}
                    onOpenLightbox={(images, initialIndex) =>
                      setLightboxState({ images, initialIndex })
                    }
                  />
                  {!isHost && !checkInRow.confirmed_by_guest_at ? (
                    <div className="rounded-xl bg-[#F0FDFA] border border-[#00B4D8]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-[#0F1E36]">
                        Verifica el kilometraje, nivel de combustible y las 4 fotos anteriores antes
                        de confirmar que recibes el vehículo conforme.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleAcceptInspection(checkInRow, 'check_in')}
                        className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Aceptar entrega conforme</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B] px-1">
                      Esperando aceptación conforme del Conductor tras revisar la evidencia.
                    </p>
                  )}
                </div>
              )}

              {activeBooking.status === 'in_progress' && isHost && !checkOutRow && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#00B4D8]/35 bg-[#F0FDFA] p-4 flex items-start gap-3 text-xs text-[#0F1E36]">
                    <Clock className="w-4 h-4 text-[#0086A8] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Viaje en curso · Esperando devolución</p>
                      <p className="mt-1 text-[#475569] leading-relaxed">
                        Cuando el conductor devuelva el vehículo y cargue las 4 fotos en vivo con el
                        odómetro y combustible final, podrás revisar toda la evidencia aquí antes de
                        aceptar la devolución.
                      </p>
                    </div>
                  </div>
                  {checkInRow && (
                    <InspectionEvidenceCard
                      title="Referencia: Acta de entrega inicial"
                      inspection={checkInRow}
                      onOpenLightbox={(images, initialIndex) =>
                        setLightboxState({ images, initialIndex })
                      }
                    />
                  )}
                </div>
              )}

              {activeBooking.status === 'in_progress' && !isHost && !checkOutRow && (
                <div className="space-y-3">
                  <p className="text-xs text-[#64748B]">
                    Como <strong>Conductor</strong>, al devolver el vehículo toma las fotos con cámara web y publica el formulario de devolución.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="number"
                      value={odometer}
                      onChange={(e) => setOdometer(e.target.value)}
                      placeholder="Odómetro final (km)"
                      className="min-h-[40px] px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
                    />
                    <select
                      value={fuelEighths}
                      onChange={(e) => setFuelEighths(e.target.value)}
                      className="min-h-[40px] px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="8">Combustible: 8/8 (Full)</option>
                      <option value="6">Combustible: 6/8</option>
                      <option value="4">Combustible: 4/8</option>
                      <option value="2">Combustible: 2/8</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {REQUIRED_ANGLES.map((a) => (
                      <CameraCaptureInput
                        key={a.key}
                        label={a.label}
                        angle={a.key}
                        userId={userId}
                        bookingId={activeBooking.id}
                        kind="check_out"
                        capturedPath={photos[a.key]}
                        onCaptured={(path) =>
                          setPhotos((prev) => ({ ...prev, [a.key]: path }))
                        }
                      />
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Observaciones de devolución (opcional)"
                    className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
                  />
                  {formNotice && <p className="text-xs text-[#B45309]">{formNotice}</p>}
                  <button
                    type="button"
                    onClick={() => void handlePublishInspection('check_out')}
                    className="min-h-[42px] px-5 py-2 rounded-lg bg-[#00B4D8] text-[#0F1E36] text-xs font-semibold"
                  >
                    Publicar formulario de devolución
                  </button>
                </div>
              )}

              {activeBooking.status === 'in_progress' && checkOutRow && (
                <div className="space-y-3">
                  <InspectionEvidenceCard
                    title="Acta de devolución publicada por el Conductor"
                    inspection={checkOutRow}
                    previousInspection={checkInRow}
                    onOpenLightbox={(images, initialIndex) =>
                      setLightboxState({ images, initialIndex })
                    }
                  />
                  {isHost && !checkOutRow.confirmed_by_host_at ? (
                    <div className="rounded-xl bg-[#F0FDFA] border border-[#00B4D8]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-[#0F1E36]">
                        Revisa el odómetro, combustible, observaciones y las 4 fotos del conductor
                        antes de aceptar la devolución y cerrar el contrato.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleAcceptInspection(checkOutRow, 'check_out')}
                        className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>Aceptar devolución conforme</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B] px-1">
                      Esperando aceptación conforme del Anfitrión tras revisar la evidencia de devolución.
                    </p>
                  )}
                </div>
              )}

              {['completed', 'closed'].includes(activeBooking.status) && (
                <div className="space-y-4">
                  <div className="rounded-lg bg-[#F0FDFA] border border-[#00B4D8]/40 p-4 text-xs text-[#0F1E36] space-y-1">
                    <p>
                      <strong>¡Viaje completado con éxito!</strong> Entrega y devolución
                      aceptadas conforme por ambas partes.
                    </p>
                    {isHost && (
                      <p className="text-[#0086A8]">
                        Se generó automáticamente tu orden de liquidación pendiente en el panel de
                        Finanzas RUEDALO. Asegúrate de tener tu método de cobro configurado en Mi
                        Perfil → Datos de cuenta.
                      </p>
                    )}
                  </div>
                  {checkInRow && (
                    <InspectionEvidenceCard
                      title="Historial · Acta de entrega inicial"
                      inspection={checkInRow}
                      onOpenLightbox={(images, initialIndex) =>
                        setLightboxState({ images, initialIndex })
                      }
                    />
                  )}
                  {checkOutRow && (
                    <InspectionEvidenceCard
                      title="Historial · Acta de devolución final"
                      inspection={checkOutRow}
                      previousInspection={checkInRow}
                      onOpenLightbox={(images, initialIndex) =>
                        setLightboxState({ images, initialIndex })
                      }
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.initialIndex}
          onClose={() => setLightboxState(null)}
        />
      )}
    </section>
  );
}
