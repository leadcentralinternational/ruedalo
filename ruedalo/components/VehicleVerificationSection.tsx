'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Car,
  Upload,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Camera,
  FileText,
  ArrowRight,
} from 'lucide-react';
import {
  getStatusLabel,
  validateVehicleVerificationForm,
  type InsuranceOption,
  type VehicleVerificationRecord,
} from '@/lib/auth-verification';
import type { Vehicle } from '@/lib/rental-logic';

interface VehicleVerificationSectionProps {
  userVehicles: Vehicle[];
  verifications: VehicleVerificationRecord[];
  onSubmitVerification: (record: VehicleVerificationRecord) => void;
}

export default function VehicleVerificationSection({
  userVehicles,
  verifications,
  onSubmitVerification,
}: VehicleVerificationSectionProps) {
  const defaultVehicle = userVehicles[0];

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    defaultVehicle?.id ?? 'custom'
  );
  const [vehicleTitle, setVehicleTitle] = useState<string>(
    defaultVehicle ? `${defaultVehicle.title} ${defaultVehicle.year}` : ''
  );
  const [city, setCity] = useState<string>(defaultVehicle?.city ?? 'Caracas');
  const [plateNumber, setPlateNumber] = useState('');
  const [vinLastSix, setVinLastSix] = useState('');
  const [ownershipDocName, setOwnershipDocName] = useState('');
  const [circulationCardName, setCirculationCardName] = useState('');
  const [insuranceOption, setInsuranceOption] =
    useState<InsuranceOption>('propia');
  const [insurerName, setInsurerName] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [insuranceDocName, setInsuranceDocName] = useState('');
  const [mileageKm, setMileageKm] = useState('');
  const [photosFront, setPhotosFront] = useState('');
  const [photosRear, setPhotosRear] = useState('');
  const [photosInterior, setPhotosInterior] = useState('');
  const [photosOdometer, setPhotosOdometer] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleVehicleSelectChange = (val: string) => {
    setSelectedVehicleId(val);
    if (val === 'custom') {
      setVehicleTitle('');
      return;
    }
    const found = userVehicles.find((v) => v.id === val);
    if (found) {
      setVehicleTitle(`${found.title} ${found.year}`);
      setCity(found.city);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validateVehicleVerificationForm({
      vehicleTitle,
      plateNumber,
      vinLastSix,
      ownershipDocName,
      circulationCardName,
      insuranceOption,
      insurerName,
      policyNumber,
      mileageKm,
      photosFront,
      photosRear,
      photosInterior,
      photosOdometer,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSuccessMsg(null);
      return;
    }

    const record: VehicleVerificationRecord = {
      vehicleId:
        selectedVehicleId === 'custom'
          ? `vver-${Date.now()}`
          : selectedVehicleId,
      vehicleTitle: vehicleTitle.trim(),
      city: city.trim() || 'Caracas',
      plateNumber: plateNumber.trim().toUpperCase(),
      vinLastSix: vinLastSix.trim().toUpperCase(),
      ownershipDocName,
      circulationCardName,
      insuranceOption,
      insurerName: insuranceOption === 'propia' ? insurerName.trim() : 'RUEDALO Protección',
      policyNumber:
        insuranceOption === 'propia' ? policyNumber.trim() : 'Gestión RUEDALO',
      insuranceDocName,
      mileageKm: mileageKm.trim(),
      photosFront,
      photosRear,
      photosInterior,
      photosOdometer,
      status: 'en_revision',
      submittedAt: new Date().toISOString(),
    };

    onSubmitVerification(record);
    setErrors({});
    setSuccessMsg(
      `Documentación de ${record.vehicleTitle} enviada. Revisión en menos de 24 horas.`
    );
  };

  return (
    <div className="space-y-8">
      {/* Existing verified / submitted vehicles */}
      {verifications.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-[#0F1E36]">
            Tus vehículos en validación ({verifications.length})
          </h2>
          <ul className="space-y-3">
            {verifications.map((item) => (
              <li
                key={item.vehicleId}
                data-testid="vehicle-verification-item"
                className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B]">
                    <span className="font-semibold text-[#0F1E36] tabular-nums">
                      Placa {item.plateNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.city}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{item.mileageKm} km</span>
                  </div>
                  <h3 className="mt-1 font-display text-base font-bold text-[#0F1E36]">
                    {item.vehicleTitle}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Seguro:{' '}
                    {item.insuranceOption === 'ruedalo'
                      ? 'Gestionado por RUEDALO'
                      : `${item.insurerName} (${item.policyNumber})`}{' '}
                    · 4 fotos de inspección cargadas
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B4C7E] shrink-0">
                  {item.status === 'verificado' ? (
                    <CheckCircle2
                      className="w-4 h-4 text-[#0086A8]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Clock className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{getStatusLabel(item.status)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Main Vehicle Verification Form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-7 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
              <Car className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                Validación documental y fotográfica del vehículo
              </h2>
              <p className="text-xs text-[#64748B]">
                Registro INTT, carnet de circulación, póliza de seguro e
                inspección de 4 ángulos.
              </p>
            </div>
          </div>

          <Link
            href="/publicar"
            className="text-xs font-semibold text-[#2B4C7E] hover:text-[#0F1E36] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span>Publicar carro nuevo</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        {successMsg && (
          <div
            role="status"
            className="rounded-xl border border-[#00B4D8]/40 bg-[#F8FAFC] p-4 flex items-center gap-3 text-sm text-[#0F1E36]"
          >
            <CheckCircle2
              className="w-5 h-5 text-[#0086A8] shrink-0"
              aria-hidden="true"
            />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Vehicle selector or title */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {userVehicles.length > 0 && (
            <div>
              <label
                htmlFor="ver-select-car"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Vehículo publicado
              </label>
              <select
                id="ver-select-car"
                value={selectedVehicleId}
                onChange={(e) => handleVehicleSelectChange(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
              >
                {userVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} {v.year} ({v.city})
                  </option>
                ))}
                <option value="custom">Otro vehículo por registrar</option>
              </select>
            </div>
          )}

          <div className={userVehicles.length > 0 ? '' : 'sm:col-span-2'}>
            <label
              htmlFor="ver-vehicle-title"
              className="block text-xs font-medium text-[#0F1E36]"
            >
              Marca, modelo y año del vehículo
            </label>
            <input
              id="ver-vehicle-title"
              type="text"
              value={vehicleTitle}
              onChange={(e) => setVehicleTitle(e.target.value)}
              placeholder="Ej. Toyota Fortuner SW4 2024"
              className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
            />
            {errors.vehicleTitle && (
              <p role="alert" className="mt-1 text-xs text-red-700">
                {errors.vehicleTitle}
              </p>
            )}
          </div>
        </div>

        {/* 1. Legal docs: Plate, VIN, INTT title, Circulation card */}
        <div className="space-y-4 pt-2 border-t border-[#E2E8F0]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F1E36]">
            <FileText className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
            <h3>01. Registro de propiedad (INTT) y carnet de circulación</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="ver-plate"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Placa
              </label>
              <input
                id="ver-plate"
                type="text"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                placeholder="Ej. AB123CD"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm uppercase text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
              />
              {errors.plateNumber && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {errors.plateNumber}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="ver-vin"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Últimos 6 del serial / VIN
              </label>
              <input
                id="ver-vin"
                type="text"
                maxLength={6}
                value={vinLastSix}
                onChange={(e) => setVinLastSix(e.target.value)}
                placeholder="Ej. 849201"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm uppercase text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
              />
              {errors.vinLastSix && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {errors.vinLastSix}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="ver-mileage"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Kilometraje actual (km)
              </label>
              <input
                id="ver-mileage"
                type="number"
                min={0}
                value={mileageKm}
                onChange={(e) => setMileageKm(e.target.value)}
                placeholder="Ej. 28500"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
              />
              {errors.mileageKm && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {errors.mileageKm}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ver-ownership-doc"
                className="flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-dashed border-[#94A3B8] hover:border-[#2B4C7E] text-xs font-medium text-[#0F1E36] cursor-pointer bg-[#F8FAFC]"
              >
                <Upload
                  className="w-4 h-4 text-[#2B4C7E] shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {ownershipDocName
                    ? `Título: ${ownershipDocName}`
                    : 'Adjuntar título de propiedad / INTT'}
                </span>
              </label>
              <input
                id="ver-ownership-doc"
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setOwnershipDocName(f.name);
                }}
                className="sr-only"
              />
              {errors.ownershipDocName && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {errors.ownershipDocName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="ver-circulation-doc"
                className="flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-dashed border-[#94A3B8] hover:border-[#2B4C7E] text-xs font-medium text-[#0F1E36] cursor-pointer bg-[#F8FAFC]"
              >
                <Upload
                  className="w-4 h-4 text-[#2B4C7E] shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {circulationCardName
                    ? `Carnet: ${circulationCardName}`
                    : 'Adjuntar carnet de circulación vigente'}
                </span>
              </label>
              <input
                id="ver-circulation-doc"
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setCirculationCardName(f.name);
                }}
                className="sr-only"
              />
              {errors.circulationCardName && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {errors.circulationCardName}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* 2. Mandatory Insurance */}
        <div className="space-y-4 pt-4 border-t border-[#E2E8F0]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F1E36]">
            <ShieldCheck
              className="w-4 h-4 text-[#2B4C7E]"
              aria-hidden="true"
            />
            <h3>02. Póliza de seguro obligatoria</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              aria-pressed={insuranceOption === 'propia'}
              onClick={() => setInsuranceOption('propia')}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors ${
                insuranceOption === 'propia'
                  ? 'border-[#0F1E36] bg-[#F8FAFC] text-[#0F1E36]'
                  : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Aporto mi propia póliza vigente (RCV / Amplia)
            </button>

            <button
              type="button"
              aria-pressed={insuranceOption === 'ruedalo'}
              onClick={() => setInsuranceOption('ruedalo')}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors ${
                insuranceOption === 'ruedalo'
                  ? 'border-[#0F1E36] bg-[#F8FAFC] text-[#0F1E36]'
                  : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Gestionar póliza obligatoria con RUEDALO
            </button>
          </div>

          {insuranceOption === 'propia' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="ver-insurer"
                  className="block text-xs font-medium text-[#0F1E36]"
                >
                  Aseguradora
                </label>
                <input
                  id="ver-insurer"
                  type="text"
                  value={insurerName}
                  onChange={(e) => setInsurerName(e.target.value)}
                  placeholder="Ej. Seguros Mercantil"
                  className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                />
                {errors.insurerName && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {errors.insurerName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="ver-policy"
                  className="block text-xs font-medium text-[#0F1E36]"
                >
                  Número de póliza
                </label>
                <input
                  id="ver-policy"
                  type="text"
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  placeholder="Ej. POL-558291"
                  className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                />
                {errors.policyNumber && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {errors.policyNumber}
                  </p>
                )}
              </div>

              <div className="flex items-end">
                <label
                  htmlFor="ver-policy-file"
                  className="w-full flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg border border-dashed border-[#94A3B8] hover:border-[#2B4C7E] text-xs font-medium text-[#0F1E36] cursor-pointer bg-[#F8FAFC]"
                >
                  <Upload
                    className="w-4 h-4 text-[#2B4C7E] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {insuranceDocName || 'PDF de póliza (opcional)'}
                  </span>
                </label>
                <input
                  id="ver-policy-file"
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setInsuranceDocName(f.name);
                  }}
                  className="sr-only"
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5">
              Nuestro equipo activará la cobertura obligatoria por viaje
              directamente antes de tu primera entrega, sin trámites externos.
            </p>
          )}
        </div>

        {/* 3. 4-Angle Photo Inspection */}
        <div className="space-y-3 pt-4 border-t border-[#E2E8F0]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F1E36]">
            <Camera className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
            <h3>03. Inspección fotográfica base (4 ángulos)</h3>
          </div>
          <p className="text-xs text-[#64748B]">
            Sirve como respaldo de estado físico al entregar y devolver el
            vehículo para la liberación del depósito.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                id: 'photo-front',
                label: 'Frente exterior',
                value: photosFront,
                setter: setPhotosFront,
              },
              {
                id: 'photo-rear',
                label: 'Parte trasera',
                value: photosRear,
                setter: setPhotosRear,
              },
              {
                id: 'photo-interior',
                label: 'Interior / asientos',
                value: photosInterior,
                setter: setPhotosInterior,
              },
              {
                id: 'photo-odometer',
                label: 'Tablero / odómetro',
                value: photosOdometer,
                setter: setPhotosOdometer,
              },
            ].map((slot) => (
              <div key={slot.id}>
                <label
                  htmlFor={slot.id}
                  className={`flex flex-col items-center justify-center text-center gap-1.5 min-h-[76px] px-3 py-3 rounded-xl border border-dashed cursor-pointer transition-colors ${
                    slot.value
                      ? 'border-[#00B4D8] bg-[#F8FAFC] text-[#0F1E36]'
                      : 'border-[#94A3B8] hover:border-[#2B4C7E] bg-white text-[#64748B]'
                  }`}
                >
                  <Camera className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                  <span className="text-xs font-medium text-[#0F1E36]">
                    {slot.label}
                  </span>
                  <span className="text-[11px] text-[#64748B] truncate max-w-full">
                    {slot.value || 'Subir foto'}
                  </span>
                </label>
                <input
                  id={slot.id}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) slot.setter(f.name);
                  }}
                  className="sr-only"
                />
              </div>
            ))}
          </div>

          {errors.photos && (
            <p role="alert" className="text-xs text-red-700">
              {errors.photos}
            </p>
          )}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
          >
            Enviar vehículo a validación
          </button>
        </div>
      </form>
    </div>
  );
}
