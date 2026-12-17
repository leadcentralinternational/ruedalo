'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { X, Upload, Trash2, Star, AlertTriangle } from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import {
  BASE_FUEL_OPTIONS,
  formatHybridFuel,
  normalizeFuelType,
  resolveVehiclePhotoUrl,
  type BaseFuelType,
  type FuelType,
  type TransmissionType,
} from '@/lib/rental-logic';
import {
  deleteVehiclePhotoFromR2,
  uploadVehiclePhotoToR2,
} from '@/lib/storage-client';
import { POPULAR_CITIES } from '@/lib/catalog';

export interface EditableVehiclePhoto {
  id: string;
  object_key: string;
  public_url: string;
  is_cover: boolean;
  sort_order: number;
}

export interface EditableVehicleRecord {
  id: string;
  make: string;
  model: string;
  year: number;
  plate: string;
  city: string;
  body_type?: string | null;
  transmission?: string | null;
  fuel_type?: string | null;
  seats?: number | null;
  daily_rate_usd: number;
  airport_delivery_available?: boolean | null;
  description?: string | null;
  status: string;
  kyv_rejection_reason: string | null;
  vehicle_photos?: EditableVehiclePhoto[] | null;
}

interface NewPhotoItem {
  tempId: string;
  file: File;
  previewUrl: string;
}

interface VehicleEditModalProps {
  vehicle: EditableVehicleRecord;
  hostId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function parseInitialFuel(rawFuel?: string | null): {
  fuelBase: BaseFuelType | 'Híbrido';
  primary: BaseFuelType;
  secondary: BaseFuelType;
  resolved: FuelType;
} {
  const normalized = normalizeFuelType(rawFuel);
  if (normalized.startsWith('Híbrido (')) {
    const inside = normalized.slice(normalized.indexOf('(') + 1, normalized.lastIndexOf(')'));
    const parts = inside.split('/').map((s) => s.trim()) as BaseFuelType[];
    const p1 = (BASE_FUEL_OPTIONS as readonly string[]).includes(parts[0])
      ? parts[0]
      : 'Gasolina';
    const p2 =
      (BASE_FUEL_OPTIONS as readonly string[]).includes(parts[1]) && parts[1] !== p1
        ? parts[1]
        : BASE_FUEL_OPTIONS.find((o) => o !== p1) ?? 'Eléctrico';
    return {
      fuelBase: 'Híbrido',
      primary: p1,
      secondary: p2,
      resolved: formatHybridFuel(p1, p2),
    };
  }
  if (normalized === 'Híbrido') {
    return {
      fuelBase: 'Híbrido',
      primary: 'Gasolina',
      secondary: 'Eléctrico',
      resolved: formatHybridFuel('Gasolina', 'Eléctrico'),
    };
  }
  return {
    fuelBase: normalized as BaseFuelType,
    primary: 'Gasolina',
    secondary: 'Eléctrico',
    resolved: normalized,
  };
}

export default function VehicleEditModal({
  vehicle,
  hostId,
  onClose,
  onSaved,
}: VehicleEditModalProps) {
  const initialFuel = parseInitialFuel(vehicle.fuel_type);

  const [make, setMake] = useState(vehicle.make);
  const [model, setModel] = useState(vehicle.model);
  const [year, setYear] = useState(String(vehicle.year));
  const [plate, setPlate] = useState(vehicle.plate);
  const [city, setCity] = useState(vehicle.city);
  const [bodyType, setBodyType] = useState(vehicle.body_type || 'suv');
  const [transmission, setTransmission] = useState<TransmissionType>(
    vehicle.transmission === 'manual' ? 'Sincrónico' : 'Automático'
  );
  const [fuelBase, setFuelBase] = useState<BaseFuelType | 'Híbrido'>(initialFuel.fuelBase);
  const [hybridPrimary, setHybridPrimary] = useState<BaseFuelType>(initialFuel.primary);
  const [hybridSecondary, setHybridSecondary] = useState<BaseFuelType>(initialFuel.secondary);
  const [fuel, setFuel] = useState<FuelType>(initialFuel.resolved);
  const [seats, setSeats] = useState(String(vehicle.seats ?? 5));
  const [dailyRate, setDailyRate] = useState(String(Math.round(vehicle.daily_rate_usd || 60)));
  const [airportDelivery, setAirportDelivery] = useState(
    Boolean(vehicle.airport_delivery_available)
  );
  const [description, setDescription] = useState(vehicle.description ?? '');

  const sortedInitialPhotos = [...(vehicle.vehicle_photos ?? [])].sort((a, b) =>
    a.is_cover === b.is_cover ? a.sort_order - b.sort_order : a.is_cover ? -1 : 1
  );

  const [existingPhotos, setExistingPhotos] =
    useState<EditableVehiclePhoto[]>(sortedInitialPhotos);
  const [removedPhotos, setRemovedPhotos] = useState<EditableVehiclePhoto[]>([]);
  const [newPhotos, setNewPhotos] = useState<NewPhotoItem[]>([]);
  const [coverKey, setCoverKey] = useState<string>(
    sortedInitialPhotos[0]?.id ?? ''
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [saving, onClose]);

  const totalPhotosCount = existingPhotos.length + newPhotos.length;

  const handleRemoveExisting = (photo: EditableVehiclePhoto) => {
    setExistingPhotos((prev) => {
      const next = prev.filter((p) => p.id !== photo.id);
      if (coverKey === photo.id) {
        setCoverKey(next[0]?.id ?? newPhotos[0]?.tempId ?? '');
      }
      return next;
    });
    setRemovedPhotos((prev) => [...prev, photo]);
  };

  const handleRemoveNew = (item: NewPhotoItem) => {
    URL.revokeObjectURL(item.previewUrl);
    setNewPhotos((prev) => {
      const next = prev.filter((p) => p.tempId !== item.tempId);
      if (coverKey === item.tempId) {
        setCoverKey(existingPhotos[0]?.id ?? next[0]?.tempId ?? '');
      }
      return next;
    });
  };

  const handleAddFiles = (files: File[]) => {
    if (files.length === 0) return;
    const additions: NewPhotoItem[] = files.map((file, idx) => ({
      tempId: `new-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setNewPhotos((prev) => {
      const next = [...prev, ...additions];
      if (!coverKey && existingPhotos.length === 0 && additions[0]) {
        setCoverKey(additions[0].tempId);
      }
      return next;
    });
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (make.trim().length < 2 || model.trim().length < 2) {
      setErrorMsg('Indica marca y modelo válidos.');
      return;
    }
    const yearNum = Number(year);
    if (Number.isNaN(yearNum) || yearNum < 1995 || yearNum > new Date().getFullYear() + 1) {
      setErrorMsg('Indica un año válido para el vehículo.');
      return;
    }
    const normalizedPlate = plate.trim().toUpperCase();
    if (normalizedPlate.length < 5) {
      setErrorMsg('Ingresa una placa válida (mín. 5 caracteres).');
      return;
    }
    const rateNum = Math.round(Number(dailyRate));
    if (Number.isNaN(rateNum) || rateNum < 10 || rateNum > 1000) {
      setErrorMsg('La tarifa diaria por 24h debe estar entre $10 y $1000 USD.');
      return;
    }
    if (fuelBase === 'Híbrido' && hybridPrimary === hybridSecondary) {
      setErrorMsg('Para vehículos híbridos debes elegir dos combustibles distintos.');
      return;
    }
    if (description.trim().length < 15) {
      setErrorMsg('Agrega una descripción breve de al menos 15 caracteres.');
      return;
    }
    if (totalPhotosCount < 5) {
      setErrorMsg(
        `El vehículo debe tener al menos 5 fotos reales obligatorias (actualmente tienes ${totalPhotosCount}).`
      );
      return;
    }

    setSaving(true);
    try {
      const supabase = createBrowserSupabaseClient();

      // Validar placa duplicada solo si cambió
      if (normalizedPlate !== vehicle.plate.trim().toUpperCase()) {
        const { data: plateExists } = await supabase.rpc('check_plate_exists', {
          p_plate: normalizedPlate,
        });
        if (plateExists) {
          throw new Error('Ya existe otro vehículo registrado con esta placa en el sistema.');
        }
      }

      // 1. Subir nuevas fotos a Cloudflare R2
      const uploadedNew: { tempId: string; objectKey: string; publicUrl: string }[] = [];
      for (const item of newPhotos) {
        const uploaded = await uploadVehiclePhotoToR2({
          vehicleId: vehicle.id,
          file: item.file,
        });
        uploadedNew.push({
          tempId: item.tempId,
          objectKey: uploaded.objectKey,
          publicUrl: uploaded.publicUrl,
        });
      }

      // 2. Insertar nuevas fotos en public.vehicle_photos
      const insertedNewRows: { id: string; tempId: string }[] = [];
      if (uploadedNew.length > 0) {
        const { data: insertedRows, error: insErr } = await supabase
          .from('vehicle_photos')
          .insert(
            uploadedNew.map((u, idx) => ({
              vehicle_id: vehicle.id,
              object_key: u.objectKey,
              public_url: u.publicUrl,
              is_cover: coverKey === u.tempId,
              sort_order: existingPhotos.length + idx,
            }))
          )
          .select('id, object_key');

        if (insErr || !insertedRows) {
          throw new Error(insErr?.message ?? 'No se pudieron registrar las nuevas fotos.');
        }
        for (const u of uploadedNew) {
          const match = insertedRows.find((r) => r.object_key === u.objectKey);
          if (match) insertedNewRows.push({ id: match.id, tempId: u.tempId });
        }
      }

      // 3. Eliminar de DB y de R2 las fotos removidas por el anfitrión
      if (removedPhotos.length > 0) {
        const { error: delErr } = await supabase
          .from('vehicle_photos')
          .delete()
          .in(
            'id',
            removedPhotos.map((p) => p.id)
          );
        if (delErr) {
          throw new Error(`No se pudieron eliminar las fotos seleccionadas: ${delErr.message}`);
        }
        await Promise.allSettled(
          removedPhotos
            .filter((p) => p.object_key)
            .map((p) => deleteVehiclePhotoFromR2(p.object_key))
        );
      }

      // 4. Reordenar y asegurar portada única (is_cover = true en índice 0)
      const allFinalIds: string[] = [
        ...existingPhotos.map((p) => p.id),
        ...insertedNewRows.map((r) => r.id),
      ];
      const resolvedCoverId =
        insertedNewRows.find((r) => r.tempId === coverKey)?.id ??
        (allFinalIds.includes(coverKey) ? coverKey : allFinalIds[0]);

      const orderedFinalIds = resolvedCoverId
        ? [resolvedCoverId, ...allFinalIds.filter((id) => id !== resolvedCoverId)]
        : allFinalIds;

      await Promise.all(
        orderedFinalIds.map((photoId, idx) =>
          supabase
            .from('vehicle_photos')
            .update({ is_cover: idx === 0, sort_order: idx })
            .eq('id', photoId)
        )
      );

      // 5. Actualizar vehículo y enviarlo de vuelta a revisión administrativa
      const seatsNum = Math.max(2, Math.min(9, Number(seats) || 5));
      const { error: updErr } = await supabase
        .from('vehicles')
        .update({
          make: make.trim(),
          model: model.trim(),
          year: yearNum,
          plate: normalizedPlate,
          city: city.trim(),
          body_type: bodyType,
          transmission: transmission === 'Automático' ? 'automatic' : 'manual',
          fuel_type: fuel,
          seats: seatsNum,
          daily_rate_usd: rateNum,
          security_deposit_usd: Math.max(120, Math.round(rateNum * 2)),
          airport_delivery_available: airportDelivery,
          description: description.trim(),
          status: 'pending_review',
          kyv_rejection_reason: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', vehicle.id)
        .eq('host_id', hostId);

      if (updErr) {
        throw new Error(updErr.message);
      }

      newPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      onSaved(
        `¡${make.trim()} ${model.trim()} actualizado! Tu publicación pasó nuevamente a estado En revisión hasta la aprobación de administración.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudieron guardar los cambios del vehículo.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1E36]/50 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-vehicle-title"
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 bg-white border-b border-[#E2E8F0] px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="edit-vehicle-title"
              className="font-display text-lg font-bold text-[#0F1E36] truncate"
            >
              Editar vehículo — {vehicle.make} {vehicle.model} ({vehicle.plate})
            </h2>
            <p className="text-xs text-[#64748B]">
              Actualiza los datos o gestiona las fotos del anuncio (mínimo 5 fotos obligatorias).
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Cerrar editor"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#0F1E36] hover:bg-[#F8FAFC]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-6">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              Al guardar cambios en tu vehículo o en sus fotografías, el anuncio volverá automáticamente a estado{' '}
              <strong>En revisión</strong> y dejará de mostrarse en el catálogo público hasta que administración apruebe la actualización.
            </p>
          </div>

          {/* Photo management */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0F1E36]">
                  Fotografías del vehículo (mínimo 5 obligatorias)
                </h3>
                <p className="text-xs text-[#64748B]">
                  Elimina cualquier imagen, agrega nuevas fotos reales y elige la portada.
                </p>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-full tabular-nums ${
                  totalPhotosCount >= 5
                    ? 'bg-[#F0FDFA] text-[#0086A8]'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {totalPhotosCount} / 5 mínimas
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {existingPhotos.map((photo) => {
                const resolved = resolveVehiclePhotoUrl(photo.public_url, photo.object_key);
                const isCover = coverKey === photo.id;
                return (
                  <div
                    key={photo.id}
                    className={`relative aspect-[4/3] rounded-xl overflow-hidden border bg-[#F8FAFC] ${
                      isCover ? 'border-[#00B4D8] ring-2 ring-[#00B4D8]/30' : 'border-[#E2E8F0]'
                    }`}
                  >
                    {resolved ? (
                      <Image
                        src={resolved}
                        alt="Foto del vehículo"
                        fill
                        unoptimized
                        sizes="180px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[11px] text-[#94A3B8]">
                        Sin vista previa
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setCoverKey(photo.id)}
                      title="Usar como portada"
                      className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                        isCover
                          ? 'bg-[#00B4D8] text-[#0F1E36]'
                          : 'bg-black/60 text-white hover:bg-black/80'
                      }`}
                    >
                      <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                      <span>{isCover ? 'Portada' : 'Fijar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveExisting(photo)}
                      aria-label="Eliminar foto"
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              {newPhotos.map((item) => {
                const isCover = coverKey === item.tempId;
                return (
                  <div
                    key={item.tempId}
                    className={`relative aspect-[4/3] rounded-xl overflow-hidden border bg-[#F8FAFC] ${
                      isCover ? 'border-[#00B4D8] ring-2 ring-[#00B4D8]/30' : 'border-[#00B4D8]/50'
                    }`}
                  >
                    <Image
                      src={item.previewUrl}
                      alt="Nueva foto"
                      fill
                      unoptimized
                      sizes="180px"
                      className="object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setCoverKey(item.tempId)}
                      title="Usar como portada"
                      className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                        isCover
                          ? 'bg-[#00B4D8] text-[#0F1E36]'
                          : 'bg-black/60 text-white hover:bg-black/80'
                      }`}
                    >
                      <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                      <span>{isCover ? 'Portada' : 'Nueva'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveNew(item)}
                      aria-label="Quitar foto nueva"
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              <label className="aspect-[4/3] rounded-xl border border-dashed border-[#94A3B8] hover:border-[#2B4C7E] bg-[#F8FAFC] flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center p-2">
                <Upload className="w-5 h-5 text-[#2B4C7E]" aria-hidden="true" />
                <span className="text-[11px] font-semibold text-[#0F1E36]">
                  Agregar fotos
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    handleAddFiles(Array.from(e.target.files ?? []));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* Vehicle specs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Marca</label>
              <input
                type="text"
                value={make}
                onChange={(e) => setMake(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Modelo</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Año</label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Carrocería</label>
              <select
                value={bodyType}
                onChange={(e) => setBodyType(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
              >
                <option value="suv">SUV</option>
                <option value="sedan">Sedán</option>
                <option value="4x4">4x4</option>
                <option value="pickup">Pickup</option>
                <option value="hatchback">Hatchback</option>
                <option value="van">Van</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Transmisión</label>
              <select
                value={transmission}
                onChange={(e) => setTransmission(e.target.value as TransmissionType)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
              >
                <option value="Automático">Automático</option>
                <option value="Sincrónico">Sincrónico</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Combustible</label>
              <select
                value={fuelBase}
                onChange={(e) => {
                  const next = e.target.value as BaseFuelType | 'Híbrido';
                  setFuelBase(next);
                  if (next === 'Híbrido') {
                    const sec =
                      hybridSecondary === hybridPrimary
                        ? BASE_FUEL_OPTIONS.find((f) => f !== hybridPrimary) ?? 'Eléctrico'
                        : hybridSecondary;
                    setHybridSecondary(sec);
                    setFuel(formatHybridFuel(hybridPrimary, sec));
                  } else {
                    setFuel(next);
                  }
                }}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
              >
                <option value="Gasolina">Gasolina</option>
                <option value="Gasoil">Gasoil</option>
                <option value="Gas">Gas</option>
                <option value="Eléctrico">Eléctrico</option>
                <option value="Híbrido">Híbrido</option>
              </select>
            </div>
          </div>

          {fuelBase === 'Híbrido' && (
            <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#0F1E36]">
                  Combustible principal
                </label>
                <select
                  value={hybridPrimary}
                  onChange={(e) => {
                    const p1 = e.target.value as BaseFuelType;
                    const p2 =
                      p1 === hybridSecondary
                        ? BASE_FUEL_OPTIONS.find((f) => f !== p1) ?? 'Eléctrico'
                        : hybridSecondary;
                    setHybridPrimary(p1);
                    setHybridSecondary(p2);
                    setFuel(formatHybridFuel(p1, p2));
                  }}
                  className="mt-1 w-full min-h-[40px] px-3 py-1.5 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                >
                  {BASE_FUEL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F1E36]">
                  Combustible secundario
                </label>
                <select
                  value={hybridSecondary}
                  onChange={(e) => {
                    const p2 = e.target.value as BaseFuelType;
                    setHybridSecondary(p2);
                    setFuel(formatHybridFuel(hybridPrimary, p2));
                  }}
                  className="mt-1 w-full min-h-[40px] px-3 py-1.5 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                >
                  {BASE_FUEL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} disabled={opt === hybridPrimary}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Placa</label>
              <input
                type="text"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm uppercase border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Ciudad</label>
              <input
                type="text"
                list="edit-city-options"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
              <datalist id="edit-city-options">
                {POPULAR_CITIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">
                Tarifa 24h (USD)
              </label>
              <input
                type="number"
                min={10}
                max={1000}
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#0F1E36]">Plazas</label>
              <input
                type="number"
                min={2}
                max={9}
                value={seats}
                onChange={(e) => setSeats(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg tabular-nums"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[#0F1E36] cursor-pointer">
            <input
              type="checkbox"
              checked={airportDelivery}
              onChange={(e) => setAirportDelivery(e.target.checked)}
              className="w-4 h-4 accent-[#0F1E36]"
            />
            <span>Ofrezco entrega directa en aeropuerto</span>
          </label>

          <div>
            <label className="block text-xs font-medium text-[#0F1E36]">
              Descripción del estado y equipamiento
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
            />
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {errorMsg}
            </p>
          )}

          <div className="pt-2 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-end gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#0F1E36] hover:bg-[#F8FAFC]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || totalPhotosCount < 5}
              className="w-full sm:w-auto min-h-[42px] px-6 py-2 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors"
            >
              {saving
                ? 'Guardando y enviando a revisión...'
                : totalPhotosCount < 5
                  ? `Faltan ${5 - totalPhotosCount} foto(s) mínima(s)`
                  : 'Guardar cambios y enviar a revisión'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
