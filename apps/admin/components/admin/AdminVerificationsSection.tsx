'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  ShieldCheck,
  XCircle,
  Car,
  UserCheck,
  CreditCard,
  Camera,
} from 'lucide-react';
import type { AdminDecisionStatus, KycReviewItem } from '@/lib/admin-logic';
import { DecisionStatusLabel } from './AdminStatusText';

interface AdminVerificationsSectionProps {
  verifications: KycReviewItem[];
  selectedItemId: string | null;
  onSelectItemId: (id: string | null) => void;
  onReviewDecision: (
    itemId: string,
    decision: Extract<AdminDecisionStatus, 'verificado' | 'rechazado'>,
    reviewerNote: string,
    documentId?: string,
    dailyRateUsd?: number,
    counterOfferOnly?: boolean
  ) => void;
}

export default function AdminVerificationsSection({
  verifications,
  selectedItemId,
  onSelectItemId,
  onReviewDecision,
}: AdminVerificationsSectionProps) {
  const [kindFilter, setKindFilter] = useState<'todos' | 'identidad' | 'conduccion' | 'vehiculo'>(
    'todos'
  );
  const [statusFilter, setStatusFilter] = useState<
    'pendientes' | 'todos' | 'verificado' | 'rechazado'
  >('todos');
  const [noteDraft, setNoteDraft] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [docNotes, setDocNotes] = useState<Record<string, string>>({});
  const [docNoteErrors, setDocNoteErrors] = useState<Record<string, string>>({});
  const [dailyRateDraft, setDailyRateDraft] = useState<string>('');
  const [priceDecisionMode, setPriceDecisionMode] = useState<'approve_proposed' | 'counter_offer'>('approve_proposed');
  const [dailyRateError, setDailyRateError] = useState<string | null>(null);
  const [openingDocPath, setOpeningDocPath] = useState<string | null>(null);

  const handleOpenSignedDoc = async (bucket: string, storagePath: string) => {
    setOpeningDocPath(storagePath);
    try {
      const res = await fetch('/api/storage/signed-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bucket, path: storagePath }),
      });
      const data = (await res.json()) as { ok?: boolean; signedUrl?: string };
      if (data.ok && data.signedUrl) {
        window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      }
    } finally {
      setOpeningDocPath(null);
    }
  };

  const filteredItems = useMemo(() => {
    return verifications.filter((item) => {
      if (kindFilter !== 'todos' && item.kind !== kindFilter) return false;
      if (statusFilter === 'pendientes') {
        return item.status === 'en_revision' || item.status === 'pendiente';
      }
      if (statusFilter !== 'todos' && item.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [verifications, kindFilter, statusFilter]);

  const activeItem =
    verifications.find((v) => v.id === selectedItemId) ??
    filteredItems[0] ??
    null;

  const handleSelectItem = (item: KycReviewItem) => {
    onSelectItemId(item.id);
    setNoteDraft(item.reviewerNote ?? '');
    setNoteError(null);
    setPriceDecisionMode('approve_proposed');
    setDailyRateDraft(item.dailyRateUsd && item.dailyRateUsd > 0 ? String(item.dailyRateUsd) : '');
    setDailyRateError(null);
  };

  const resolveVehicleRatePayload = (): { ok: boolean; counterOfferUsd?: number } => {
    if (!activeItem || activeItem.kind !== 'vehiculo') return { ok: true };
    if (priceDecisionMode === 'approve_proposed') {
      if (!activeItem.dailyRateUsd || activeItem.dailyRateUsd < 10) {
        setDailyRateError('El anfitrión no propuso una tarifa válida; envía una contraoferta.');
        return { ok: false };
      }
      setDailyRateError(null);
      return { ok: true };
    }
    const candidate = Number(dailyRateDraft);
    if (Number.isNaN(candidate) || candidate < 10) {
      setDailyRateError('Ingresa una contraoferta válida (mínimo $10 USD por 24h).');
      return { ok: false };
    }
    setDailyRateError(null);
    return { ok: true, counterOfferUsd: candidate };
  };

  const handleDocApprove = (docId: string) => {
    if (!activeItem) return;
    const rateCheck = resolveVehicleRatePayload();
    if (!rateCheck.ok) return;
    const perDocNote = (docNotes[docId] ?? '').trim();
    onReviewDecision(
      activeItem.id,
      'verificado',
      perDocNote || 'Documento aprobado por operaciones.',
      docId,
      rateCheck.counterOfferUsd
    );
    setDocNoteErrors((prev) => {
      const next = { ...prev };
      delete next[docId];
      return next;
    });
  };

  const handleDocReject = (docId: string) => {
    if (!activeItem) return;
    const perDocNote = (docNotes[docId] ?? '').trim();
    if (perDocNote.length < 8) {
      setDocNoteErrors((prev) => ({
        ...prev,
        [docId]: 'Indica el motivo para pedir actualización de este documento (mínimo 8 caracteres).',
      }));
      return;
    }
    onReviewDecision(activeItem.id, 'rechazado', perDocNote, docId);
    setDocNoteErrors((prev) => {
      const next = { ...prev };
      delete next[docId];
      return next;
    });
  };

  const handleApprove = () => {
    if (!activeItem) return;
    const rateCheck = resolveVehicleRatePayload();
    if (!rateCheck.ok) return;
    onReviewDecision(
      activeItem.id,
      'verificado',
      noteDraft.trim() || 'Documentación validada y aprobada por operaciones.',
      undefined,
      rateCheck.counterOfferUsd
    );
    setNoteError(null);
  };

  const handleReject = () => {
    if (!activeItem) return;
    if (noteDraft.trim().length < 8) {
      setNoteError(
        'Indica el motivo del rechazo o corrección solicitada (mínimo 8 caracteres).'
      );
      return;
    }
    onReviewDecision(activeItem.id, 'rechazado', noteDraft.trim());
    setNoteError(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
          Verificaciones KYC y flota
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Revisa cédulas, licencias de conducir, certificados médicos, títulos INTT y fotos de inspección antes de activar cuentas o vehículos.
        </p>
      </div>

      {/* Filter strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg self-start overflow-x-auto">
          {(
            [
              { id: 'todos', label: 'Todos los tipos' },
              { id: 'identidad', label: 'Nivel 1 · Identidad' },
              { id: 'conduccion', label: 'Nivel 2 · Conducción' },
              { id: 'vehiculo', label: 'Vehículos INTT' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setKindFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                kindFilter === tab.id
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg self-start sm:self-auto overflow-x-auto">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'pendientes', label: 'Pendientes' },
              { id: 'verificado', label: 'Aprobados' },
              { id: 'rechazado', label: 'Rechazados' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st.id
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Queue list */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between text-xs font-semibold text-[#64748B]">
            <span>Expedientes ({filteredItems.length})</span>
            <span>Estado</span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[#0F1E36]">
                Sin expedientes en esta vista
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Cambia el filtro superior para revisar otros estados o categorías.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2E8F0]">
              {filteredItems.map((item) => {
                const isSelected = activeItem?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className={`w-full px-5 py-4 text-left transition-colors flex items-start justify-between gap-3 ${
                        isSelected ? 'bg-[#F1F5F9]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
                          {item.kind === 'identidad' ? (
                            <UserCheck
                              className="w-3.5 h-3.5 text-[#0086A8] shrink-0"
                              aria-hidden="true"
                            />
                          ) : item.kind === 'conduccion' ? (
                            <CreditCard
                              className="w-3.5 h-3.5 text-[#2B4C7E] shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <Car
                              className="w-3.5 h-3.5 text-[#0086A8] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">
                            {item.roleLabel} · {item.city}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[#0F1E36] truncate">
                          {item.applicantName}
                        </p>
                        <p className="text-xs text-[#64748B] truncate">
                          {item.subjectTitle}
                        </p>
                      </div>
                      <div className="shrink-0 pt-0.5">
                        <DecisionStatusLabel status={item.status} />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Inspection panel */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6">
          {!activeItem ? (
            <div className="py-16 text-center">
              <ShieldCheck
                className="w-8 h-8 text-[#CBD5E1] mx-auto"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-[#0F1E36]">
                Selecciona un expediente para inspeccionar
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-5 border-b border-[#E2E8F0]">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#64748B]">
                    <span>
                      {activeItem.kind === 'identidad'
                        ? 'Nivel 1 · Identidad (habilita publicar vehículos)'
                        : activeItem.kind === 'conduccion'
                          ? 'Nivel 2 · Conducción (habilita alquilar vehículos)'
                          : 'Verificación vehicular (KYV)'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#2B4C7E] font-medium">
                      {activeItem.documentCode}
                    </span>
                  </div>
                  <h2 className="mt-1 font-display text-xl font-bold text-[#0F1E36]">
                    {activeItem.applicantName}
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {activeItem.applicantEmail} · {activeItem.city} · Vigencia
                    hasta {activeItem.expiryDate}
                  </p>
                </div>
                <DecisionStatusLabel status={activeItem.status} />
              </div>

              {/* Document checklist */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[#64748B]">
                  Recaudos y archivos adjuntos
                </h3>
                <ul className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden">
                  {activeItem.checklist.map((doc) => {
                    const docState = doc.docStatus ?? doc.value;
                    const isDocApproved = docState === 'approved';
                    const isDocRejected = docState === 'rejected';

                    return (
                      <li
                        key={doc.id ?? doc.label}
                        className="px-4 py-3.5 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold text-[#0F1E36]">
                                {doc.label}
                              </p>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  isDocApproved
                                    ? 'bg-[#E6F9FD] text-[#0086A8]'
                                    : isDocRejected
                                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                      : 'bg-[#F1F5F9] text-[#475569]'
                                }`}
                              >
                                {isDocApproved
                                  ? 'Aprobado'
                                  : isDocRejected
                                    ? 'Actualización pedida'
                                    : 'En revisión'}
                              </span>
                              {doc.expiresAt && (
                                <span className="text-[11px] text-[#64748B]">
                                  Vence: {doc.expiresAt}
                                </span>
                              )}
                            </div>
                            {doc.metadata && doc.metadata.capture_source === 'live_camera' && (
                              <div className="mt-1.5 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md bg-[#F0FDFA] border border-[#00B4D8]/35 px-2 py-1 text-[11px] text-[#0F1E36]">
                                <span className="inline-flex items-center gap-1 font-semibold text-[#0086A8]">
                                  <Camera className="w-3 h-3" aria-hidden="true" />
                                  Captura en vivo
                                </span>
                                {doc.metadata.captured_at_local && (
                                  <span className="font-mono">
                                    {doc.metadata.captured_at_local}
                                    {doc.metadata.timezone ? ` (${doc.metadata.timezone})` : ''}
                                  </span>
                                )}
                                {doc.metadata.camera_label && (
                                  <span className="text-[#64748B]">
                                    · {doc.metadata.camera_label}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 min-w-0 max-w-full">
                            <span
                              title={doc.fileName}
                              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#2B4C7E] min-w-0 flex-1"
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">{doc.fileName}</span>
                            </span>
                            {doc.bucket && doc.storagePath && (
                              <button
                                type="button"
                                disabled={openingDocPath === doc.storagePath}
                                onClick={() => handleOpenSignedDoc(doc.bucket!, doc.storagePath!)}
                                className="px-2.5 py-1 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#0F1E36] shrink-0 whitespace-nowrap"
                              >
                                {openingDocPath === doc.storagePath ? 'Abriendo...' : 'Ver (60s)'}
                              </button>
                            )}
                          </div>
                        </div>

                        {doc.id && (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={docNotes[doc.id] ?? doc.reviewerNote ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDocNotes((prev) => ({ ...prev, [doc.id!]: val }));
                                if (docNoteErrors[doc.id!]) {
                                  setDocNoteErrors((prev) => {
                                    const next = { ...prev };
                                    delete next[doc.id!];
                                    return next;
                                  });
                                }
                              }}
                              placeholder={`Comentario u observación para ${doc.label}...`}
                              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                            />
                            {docNoteErrors[doc.id] && (
                              <p className="text-[11px] text-[#B91C1C]">
                                {docNoteErrors[doc.id]}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={isDocApproved || isDocRejected}
                                onClick={() => handleDocApprove(doc.id!)}
                                className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                                  isDocApproved
                                    ? 'bg-[#E6F9FD] text-[#0086A8] cursor-default'
                                    : isDocRejected
                                      ? 'bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed'
                                      : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isDocApproved ? 'Aprobado' : 'Aprobar'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isDocRejected}
                                onClick={() => handleDocReject(doc.id!)}
                                className={`min-h-[32px] px-3 py-1 rounded-md border text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                                  isDocRejected
                                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] cursor-default'
                                    : 'border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] text-[#B91C1C]'
                                }`}
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>
                                  {isDocRejected ? 'Actualización pedida' : 'Pedir actualización'}
                                </span>
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Reviewer note + decision controls */}
              <div className="pt-2 space-y-3">
                {activeItem.kind === 'vehiculo' && (
                  <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F1E36]">
                        Validación de tarifa por 24h
                      </span>
                      <span className="text-xs font-bold text-[#0086A8] tabular-nums">
                        Propuesta del anfitrión: ${activeItem.dailyRateUsd ?? 0}/día
                      </span>
                    </div>

                    <div className="space-y-2 text-xs text-[#0F1E36]">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="kyv-price-mode"
                          checked={priceDecisionMode === 'approve_proposed'}
                          onChange={() => {
                            setPriceDecisionMode('approve_proposed');
                            setDailyRateError(null);
                          }}
                        />
                        <span>
                          <strong>Aprobar tarifa propuesta</strong> (${activeItem.dailyRateUsd ?? 0}/día) y publicar directamente
                        </span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="kyv-price-mode"
                          checked={priceDecisionMode === 'counter_offer'}
                          onChange={() => {
                            setPriceDecisionMode('counter_offer');
                            setDailyRateError(null);
                          }}
                        />
                        <span>
                          <strong>Enviar contraoferta</strong> al anfitrión para su aprobación
                        </span>
                      </label>
                    </div>

                    {priceDecisionMode === 'counter_offer' && (
                      <div className="pt-1 flex flex-wrap items-end gap-2">
                        <div>
                          <label
                            htmlFor="kyv-daily-rate"
                            className="block text-[11px] font-semibold text-[#0F1E36]"
                          >
                            Nueva tarifa contraoferta (USD / 24h)
                          </label>
                          <input
                            id="kyv-daily-rate"
                            type="number"
                            min={10}
                            max={1000}
                            value={dailyRateDraft}
                            onChange={(e) => {
                              setDailyRateDraft(e.target.value);
                              if (dailyRateError) setDailyRateError(null);
                            }}
                            placeholder="Ej. 65"
                            className="mt-1 w-44 min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-semibold text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const rateCheck = resolveVehicleRatePayload();
                            if (!rateCheck.ok || !rateCheck.counterOfferUsd) return;
                            onReviewDecision(
                              activeItem.id,
                              'verificado',
                              noteDraft.trim() || `Contraoferta de tarifa: $${rateCheck.counterOfferUsd}/24h`,
                              undefined,
                              rateCheck.counterOfferUsd,
                              true
                            );
                          }}
                          className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold transition-colors"
                        >
                          Enviar contraoferta
                        </button>
                      </div>
                    )}

                    {dailyRateError && (
                      <p className="text-xs text-[#B91C1C]">{dailyRateError}</p>
                    )}
                  </div>
                )}

                <label
                  htmlFor="kyc-reviewer-note"
                  className="block text-xs font-semibold text-[#0F1E36]"
                >
                  Nota de auditoría / observación para el usuario
                </label>
                <textarea
                  id="kyc-reviewer-note"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => {
                    setNoteDraft(e.target.value);
                    if (noteError) setNoteError(null);
                  }}
                  placeholder="Agrega observaciones internas o indica qué documento requiere nueva foto..."
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                />
                {noteError && (
                  <p className="text-xs text-[#B91C1C]">{noteError}</p>
                )}

                {activeItem.reviewerNote && (
                  <p className="text-xs text-[#64748B]">
                    Última nota guardada:{' '}
                    <span className="text-[#0F1E36] font-medium">
                      {activeItem.reviewerNote}
                    </span>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={activeItem.status === 'verificado' || activeItem.status === 'rechazado'}
                    onClick={handleApprove}
                    className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      activeItem.status === 'verificado'
                        ? 'bg-[#E6F9FD] text-[#0086A8] cursor-default'
                        : activeItem.status === 'rechazado'
                          ? 'bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed'
                          : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {activeItem.status === 'verificado' ? 'Aprobado' : 'Aprobar verificación'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={activeItem.status === 'rechazado'}
                    onClick={handleReject}
                    className={`min-h-[40px] px-4 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      activeItem.status === 'rechazado'
                        ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] cursor-default'
                        : 'border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {activeItem.status === 'rechazado'
                        ? 'Actualización pedida'
                        : 'Pedir actualización'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
