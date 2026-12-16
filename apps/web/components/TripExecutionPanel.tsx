'use client';

import { useEffect, useState } from 'react';
import { Phone, MessageSquare, Send, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import CameraCaptureInput from '@/components/CameraCaptureInput';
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

              {activeBooking.status === 'confirmed' && checkInRow && (
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2 text-xs">
                  <p className="font-semibold text-[#0F1E36]">
                    Entrega publicada por el Anfitrión · Odómetro: {checkInRow.odometer_km} km · Combustible: {checkInRow.fuel_level_eighths}/8
                  </p>
                  {!isHost && !checkInRow.confirmed_by_guest_at ? (
                    <button
                      type="button"
                      onClick={() => void handleAcceptInspection(checkInRow, 'check_in')}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] text-white font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Aceptar entrega conforme</span>
                    </button>
                  ) : (
                    <p className="text-[#64748B]">
                      Esperando aceptación conforme del Conductor.
                    </p>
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
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2 text-xs">
                  <p className="font-semibold text-[#0F1E36]">
                    Devolución publicada por el Conductor · Odómetro: {checkOutRow.odometer_km} km · Combustible: {checkOutRow.fuel_level_eighths}/8
                  </p>
                  {isHost && !checkOutRow.confirmed_by_host_at ? (
                    <button
                      type="button"
                      onClick={() => void handleAcceptInspection(checkOutRow, 'check_out')}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] text-white font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Aceptar devolución conforme</span>
                    </button>
                  ) : (
                    <p className="text-[#64748B]">
                      Esperando aceptación conforme del Anfitrión.
                    </p>
                  )}
                </div>
              )}

              {activeBooking.status === 'completed' && (
                <div className="rounded-lg bg-[#F0FDFA] border border-[#00B4D8]/40 p-4 text-xs text-[#0F1E36]">
                  <strong>¡Viaje completado con éxito!</strong> Entrega y devolución
                  aceptadas conforme por ambas partes.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
