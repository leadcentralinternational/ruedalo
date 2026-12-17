'use client';

import { useEffect, useState } from 'react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { calculateAgeFromIsoDate, getLocalTodayIso } from '@ruedalo/types';
import { uploadPrivateKycDocument } from '@/lib/storage-client';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Upload,
  Smartphone,
  IdCard,
  CreditCard,
  Camera,
} from 'lucide-react';
import {
  computeIdentityProgress,
  getStatusLabel,
  validateDriverLicense,
  validateIdentityDocument,
  validateMedicalSelfie,
  type DriverLicenseStep,
  type IdentityDocumentStep,
  type IdentityVerificationState,
  type MedicalSelfieStep,
  type VerificationStatus,
} from '@/lib/auth-verification';

export interface DbClientKycSnapshot {
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  birth_date?: string | null;
  phone_whatsapp?: string | null;
  national_id_type?: string | null;
  national_id_number?: string | null;
  national_id_expires_at?: string | null;
  driver_license_number?: string | null;
  driver_license_grade?: string | null;
  driver_license_expires_at?: string | null;
  medical_cert_expires_at?: string | null;
}

interface IdentityVerificationSectionProps {
  identity: IdentityVerificationState;
  dbClient?: DbClientKycSnapshot | null;
  dbKycStatus?: string;
  dbDocStatuses?: Record<string, string>;
  dbDocNotes?: Record<string, string | null>;
  dbDocFiles?: Record<string, string>;
  onDocumentUploaded?: () => void;
  onVerifyPhone: (phone: string) => Promise<void> | void;
  onSubmitDocument: (payload: Omit<IdentityDocumentStep, 'status' | 'updatedAt'>) => void;
  onSubmitLicense: (payload: Omit<DriverLicenseStep, 'status' | 'updatedAt'>) => void;
  onSubmitMedicalSelfie: (
    payload: Omit<MedicalSelfieStep, 'status' | 'updatedAt'>
  ) => void;
}

function StatusIndicator({ status }: { status: VerificationStatus }) {
  if (status === 'verificado') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0086A8]">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{getStatusLabel(status)}</span>
      </span>
    );
  }
  if (status === 'en_revision') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B4C7E]">
        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{getStatusLabel(status)}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{getStatusLabel(status)}</span>
    </span>
  );
}

export default function IdentityVerificationSection({
  identity,
  dbClient,
  dbKycStatus,
  dbDocStatuses,
  dbDocNotes,
  dbDocFiles,
  onDocumentUploaded,
  onVerifyPhone,
  onSubmitDocument,
  onSubmitLicense,
  onSubmitMedicalSelfie,
}: IdentityVerificationSectionProps) {
  const progress = computeIdentityProgress(identity);
  const todayISO = getLocalTodayIso();
  const [submittingStep, setSubmittingStep] = useState<'phone' | 'document' | 'license' | 'selfie' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const resolveStepStatus = (
    docTypeKey: string,
    localStatus: VerificationStatus
  ): VerificationStatus => {
    const dbStatus = dbDocStatuses?.[docTypeKey];
    if (dbStatus === 'rejected') return 'pendiente';
    if (dbStatus === 'approved') return 'verificado';
    if (dbStatus === 'pending_review') return 'en_revision';
    if (dbKycStatus === 'approved') return 'verificado';
    return localStatus;
  };

  const docStatus = resolveStepStatus('id_front', identity.document.status);
  const licStatus = resolveStepStatus('license_front', identity.license.status);
  const selfieStatus = resolveStepStatus('selfie_with_id', identity.medicalSelfie.status);

  const verifiedDbPhone = (dbClient?.phone_whatsapp ?? '').trim();
  const hasVerifiedPhoneInDb = verifiedDbPhone.replace(/\D/g, '').length >= 7;
  const phoneDone = hasVerifiedPhoneInDb;
  const isPhoneLocked = hasVerifiedPhoneInDb;
  const isDocLocked = docStatus === 'en_revision' || docStatus === 'verificado';
  const isLicLocked = licStatus === 'en_revision' || licStatus === 'verificado';
  const isSelfieLocked = selfieStatus === 'en_revision' || selfieStatus === 'verificado';

  const effectiveCompleted = [
    phoneDone,
    docStatus !== 'pendiente',
    licStatus !== 'pendiente',
    selfieStatus !== 'pendiente',
  ].filter(Boolean).length;
  const effectivePercent = Math.round((effectiveCompleted / progress.total) * 100);
  const isDocRejected = dbDocStatuses?.['id_front'] === 'rejected';
  const isLicRejected = dbDocStatuses?.['license_front'] === 'rejected';
  const isSelfieRejected = dbDocStatuses?.['selfie_with_id'] === 'rejected';

  // 1. Phone OTP state
  const [phoneInput, setPhoneInput] = useState(
    verifiedDbPhone || identity.phone.phone || ''
  );
  const [sentCode, setSentCode] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // 2. Document state (includes Nombres, Apellidos, Fecha de nacimiento)
  const [firstName, setFirstName] = useState(dbClient?.first_name ?? '');
  const [lastName, setLastName] = useState(dbClient?.last_name ?? '');
  const [birthDate, setBirthDate] = useState(dbClient?.birth_date ?? '');
  const [docType, setDocType] = useState<'Cédula' | 'Pasaporte'>(
    dbClient?.national_id_type === 'P' ? 'Pasaporte' : identity.document.docType
  );
  const [docNumber, setDocNumber] = useState(
    dbClient?.national_id_number ?? identity.document.docNumber
  );
  const [docExpiry, setDocExpiry] = useState(
    dbClient?.national_id_expires_at ?? identity.document.expiryDate
  );
  const [docFile, setDocFile] = useState(
    dbDocFiles?.['id_front'] ?? identity.document.fileName
  );
  const [docRawFile, setDocRawFile] = useState<File | null>(null);
  const [docErrors, setDocErrors] = useState<Record<string, string>>({});

  // 3. License state
  const [licNumber, setLicNumber] = useState(
    dbClient?.driver_license_number ?? identity.license.licenseNumber
  );
  const [licGrade, setLicGrade] = useState<DriverLicenseStep['grade']>(
    (dbClient?.driver_license_grade as DriverLicenseStep['grade'] | null) ??
      identity.license.grade
  );
  const [licExpiry, setLicExpiry] = useState(
    dbClient?.driver_license_expires_at ?? identity.license.expiryDate
  );
  const [licFile, setLicFile] = useState(
    dbDocFiles?.['license_front'] ?? identity.license.fileName
  );
  const [licRawFile, setLicRawFile] = useState<File | null>(null);
  const [licErrors, setLicErrors] = useState<Record<string, string>>({});

  // 4. Medical + Selfie state
  const [medNumber, setMedNumber] = useState(
    identity.medicalSelfie.medicalCertNumber
  );
  const [medExpiry, setMedExpiry] = useState(
    dbClient?.medical_cert_expires_at ?? identity.medicalSelfie.medicalExpiryDate
  );
  const [selfieFile, setSelfieFile] = useState(
    dbDocFiles?.['selfie_with_id'] ?? identity.medicalSelfie.selfieFileName
  );
  const [selfieRawFile, setSelfieRawFile] = useState<File | null>(null);
  const [medErrors, setMedErrors] = useState<Record<string, string>>({});

  // Hidratar campos persistidos desde PostgreSQL para que no se borren al enviar/recargar
  useEffect(() => {
    if (!dbClient) return;
    if (dbClient.phone_whatsapp) {
      setPhoneInput(dbClient.phone_whatsapp);
    }
    if (dbClient.first_name) {
      setFirstName((prev) => (isDocLocked || !prev ? dbClient.first_name ?? '' : prev));
    }
    if (dbClient.last_name) {
      setLastName((prev) => (isDocLocked || !prev ? dbClient.last_name ?? '' : prev));
    }
    if (dbClient.birth_date) {
      setBirthDate((prev) => (isDocLocked || !prev ? dbClient.birth_date ?? '' : prev));
    }
    if (dbClient.national_id_type) {
      const mapped = dbClient.national_id_type === 'P' ? 'Pasaporte' : 'Cédula';
      setDocType((prev) => (isDocLocked ? mapped : prev || mapped));
    }
    if (dbClient.national_id_number) {
      setDocNumber((prev) =>
        isDocLocked || !prev ? dbClient.national_id_number ?? '' : prev
      );
    }
    if (dbClient.national_id_expires_at) {
      setDocExpiry((prev) =>
        isDocLocked || !prev ? dbClient.national_id_expires_at ?? '' : prev
      );
    }
    if (dbClient.driver_license_number) {
      setLicNumber((prev) =>
        isLicLocked || !prev ? dbClient.driver_license_number ?? '' : prev
      );
    }
    if (dbClient.driver_license_grade) {
      const grade = dbClient.driver_license_grade as DriverLicenseStep['grade'];
      setLicGrade((prev) => (isLicLocked ? grade : prev || grade));
    }
    if (dbClient.driver_license_expires_at) {
      setLicExpiry((prev) =>
        isLicLocked || !prev ? dbClient.driver_license_expires_at ?? '' : prev
      );
    }
    if (dbClient.medical_cert_expires_at) {
      setMedExpiry((prev) =>
        isSelfieLocked || !prev ? dbClient.medical_cert_expires_at ?? '' : prev
      );
    }
  }, [dbClient, isDocLocked, isLicLocked, isSelfieLocked]);

  useEffect(() => {
    if (!dbDocFiles) return;
    if (dbDocFiles['id_front'] && !isDocRejected && !docRawFile) {
      setDocFile(dbDocFiles['id_front']);
    }
    if (dbDocFiles['license_front'] && !isLicRejected && !licRawFile) {
      setLicFile(dbDocFiles['license_front']);
    }
    if (dbDocFiles['selfie_with_id'] && !isSelfieRejected && !selfieRawFile) {
      setSelfieFile(dbDocFiles['selfie_with_id']);
    }
  }, [dbDocFiles, isDocRejected, isLicRejected, isSelfieRejected, docRawFile, licRawFile, selfieRawFile]);

  // Si el administrador solicitó actualización de un documento, limpiar el archivo anterior para obligar a cargar uno nuevo
  useEffect(() => {
    if (isDocRejected && !docRawFile && docFile) {
      setDocFile('');
    }
  }, [isDocRejected, docRawFile, docFile]);

  useEffect(() => {
    if (isLicRejected && !licRawFile && licFile) {
      setLicFile('');
    }
  }, [isLicRejected, licRawFile, licFile]);

  useEffect(() => {
    if (isSelfieRejected && !selfieRawFile && selfieFile) {
      setSelfieFile('');
    }
  }, [isSelfieRejected, selfieRawFile, selfieFile]);

  const handleSendOtp = () => {
    if (isPhoneLocked) return;
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 7) {
      setPhoneError('Ingresa un número de teléfono válido.');
      return;
    }
    setPhoneError(null);
    setSentCode('482910');
    setOtpInput('');
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPhoneLocked) return;
    if (!sentCode) {
      setPhoneError('Primero solicita el código SMS.');
      return;
    }
    if (otpInput.trim() !== sentCode) {
      setPhoneError('El código ingresado no coincide. Verifica los 6 dígitos.');
      return;
    }
    setPhoneError(null);
    setSubmittingStep('phone');
    try {
      const cleanPhone = phoneInput.trim();
      await onVerifyPhone(cleanPhone);
      setSentCode(null);
      setOtpInput('');
      onDocumentUploaded?.();
      setToastMessage(`¡Teléfono validado y guardado (${cleanPhone})!`);
    } catch (err) {
      setPhoneError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar tu número de teléfono. Intenta nuevamente.'
      );
    } finally {
      setSubmittingStep(null);
    }
  };

  const handleDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateIdentityDocument({
      docNumber,
      expiryDate: docExpiry,
      fileName: docFile,
    });
    if (firstName.trim().length < 2) {
      errs.firstName = 'Ingresa tus nombres.';
    }
    if (lastName.trim().length < 2) {
      errs.lastName = 'Ingresa tus apellidos.';
    }
    if (!birthDate) {
      errs.birthDate = 'Indica tu fecha de nacimiento.';
    } else {
      const age = calculateAgeFromIsoDate(birthDate);
      if (Number.isNaN(age) || age < 21) {
        errs.birthDate = 'Debes tener al menos 21 años.';
      }
    }
    if (Object.keys(errs).length > 0) {
      setDocErrors(errs);
      return;
    }
    setDocErrors({});
    setSubmittingStep('document');
    try {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        throw new Error('Debes iniciar sesión para enviar tu documento.');
      }
      if (!docRawFile) {
        throw new Error('Adjunta un archivo de imagen o PDF válido.');
      }
      await uploadPrivateKycDocument({
        userId: data.user.id,
        docType: 'id_front',
        file: docRawFile,
        expiresAt: docExpiry,
      });
      const { error: updErr } = await supabase
        .from('clients')
        .update({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: `${firstName.trim()} ${lastName.trim()}`,
          birth_date: birthDate || null,
          national_id_type: docType === 'Pasaporte' ? 'P' : 'V',
          national_id_number: docNumber.trim(),
          national_id_expires_at: docExpiry || null,
        })
        .eq('id', data.user.id);
      if (updErr) {
        throw new Error(updErr.message);
      }
    } catch (err) {
      setDocErrors({
        fileName:
          err instanceof Error
            ? err.message
            : 'No se pudo subir el documento. Intenta nuevamente.',
      });
      setSubmittingStep(null);
      return;
    } finally {
      setSubmittingStep(null);
    }
    onSubmitDocument({
      docType,
      docNumber: docNumber.trim(),
      expiryDate: docExpiry,
      fileName: docFile,
    });
    onDocumentUploaded?.();
    setToastMessage('¡Documento de identidad enviado con éxito! Quedó en espera de validación.');
  };

  const handleLicenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateDriverLicense({
      licenseNumber: licNumber,
      expiryDate: licExpiry,
      fileName: licFile,
    });
    if (Object.keys(errs).length > 0) {
      setLicErrors(errs);
      return;
    }
    setLicErrors({});
    setSubmittingStep('license');
    try {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        throw new Error('Debes iniciar sesión para enviar tu licencia.');
      }
      if (!licRawFile) {
        throw new Error('Adjunta una foto legible de tu licencia.');
      }
      await uploadPrivateKycDocument({
        userId: data.user.id,
        docType: 'license_front',
        file: licRawFile,
        expiresAt: licExpiry,
      });
      const { error: updErr } = await supabase
        .from('clients')
        .update({
          driver_license_number: licNumber.trim(),
          driver_license_grade: licGrade,
          driver_license_expires_at: licExpiry || null,
        })
        .eq('id', data.user.id);
      if (updErr) {
        throw new Error(updErr.message);
      }
    } catch (err) {
      setLicErrors({
        fileName:
          err instanceof Error
            ? err.message
            : 'No se pudo subir la licencia. Intenta nuevamente.',
      });
      setSubmittingStep(null);
      return;
    } finally {
      setSubmittingStep(null);
    }
    onSubmitLicense({
      licenseNumber: licNumber.trim(),
      grade: licGrade,
      expiryDate: licExpiry,
      fileName: licFile,
    });
    onDocumentUploaded?.();
    setToastMessage('¡Licencia de conducir enviada con éxito! Quedó en espera de validación.');
  };

  const handleMedicalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateMedicalSelfie({
      medicalCertNumber: medNumber,
      medicalExpiryDate: medExpiry,
      selfieFileName: selfieFile,
    });
    if (Object.keys(errs).length > 0) {
      setMedErrors(errs);
      return;
    }
    setSubmittingStep('selfie');
    try {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        throw new Error('Debes iniciar sesión para enviar tu selfie y certificado.');
      }
      if (!selfieRawFile) {
        throw new Error('Adjunta una foto nítida de tu selfie y certificado.');
      }
      await uploadPrivateKycDocument({
        userId: data.user.id,
        docType: 'selfie_with_id',
        file: selfieRawFile,
        expiresAt: medExpiry,
      });
      const { error: updErr } = await supabase
        .from('clients')
        .update({
          medical_cert_expires_at: medExpiry || null,
        })
        .eq('id', data.user.id);
      if (updErr) {
        throw new Error(updErr.message);
      }
    } catch (err) {
      setMedErrors({
        selfieFileName:
          err instanceof Error
            ? err.message
            : 'No se pudo subir el archivo. Intenta nuevamente.',
      });
      setSubmittingStep(null);
      return;
    } finally {
      setSubmittingStep(null);
    }
    setMedErrors({});
    onSubmitMedicalSelfie({
      medicalCertNumber: medNumber.trim(),
      medicalExpiryDate: medExpiry,
      selfieFileName: selfieFile,
    });
    onDocumentUploaded?.();
    setToastMessage('¡Selfie y certificado enviados con éxito! Quedaron en espera de validación.');
  };

  return (
    <div className="space-y-8">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-[#00B4D8]/40 bg-[#0F1E36] text-white px-4 py-3 shadow-lg flex items-start gap-3"
        >
          <CheckCircle2 className="w-5 h-5 text-[#00B4D8] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs leading-relaxed flex-1">{toastMessage}</div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-white/70 hover:text-white text-xs font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Progress summary bar */}
      <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1E36]">
              Progreso de validación de identidad
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Completa los 4 métodos requeridos para alquilar o publicar carros
              con protección RUEDALO.
            </p>
          </div>
          <div
            data-testid="identity-progress"
            className="text-sm font-display font-bold text-[#0F1E36] tabular-nums shrink-0"
          >
            {dbKycStatus === 'approved' && phoneDone
              ? `${progress.total} de ${progress.total} aprobados (100%)`
              : `${effectiveCompleted} de ${progress.total} completados (${effectivePercent}%)`}
          </div>
        </div>
        <div
          aria-hidden="true"
          className="mt-4 h-2 w-full rounded-full bg-[#E2E8F0] overflow-hidden"
        >
          <div
            className="h-full bg-[#00B4D8] transition-all duration-300"
            style={{ width: `${effectivePercent}%` }}
          />
        </div>
      </div>

      {/* Method 1: Phone OTP */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
              <Smartphone className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#0F1E36]">
                01. Verificación de teléfono (SMS / WhatsApp)
              </h3>
              <p className="text-xs text-[#64748B]">
                Necesario para coordinar entregas y recibir alertas de viaje.
              </p>
            </div>
          </div>
          <StatusIndicator status={phoneDone ? 'verificado' : 'pendiente'} />
        </div>

        <form onSubmit={handleVerifyOtp} noValidate className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-7">
              <label
                htmlFor="id-phone-input"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Número de teléfono
              </label>
              <input
                id="id-phone-input"
                type="tel"
                value={phoneInput}
                disabled={isPhoneLocked}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+58 412 555 1234"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
            </div>
            <div className="sm:col-span-5">
              {isPhoneLocked ? (
                <div className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#E6F9FD] text-[#0086A8] text-xs font-semibold flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Número validado</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={submittingStep === 'phone'}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-[#0F1E36] text-xs font-semibold text-[#0F1E36] hover:bg-[#F8FAFC] transition-colors disabled:opacity-50"
                >
                  {sentCode ? 'Reenviar código' : 'Enviar código de verificación'}
                </button>
              )}
            </div>
          </div>

          {sentCode && !isPhoneLocked && (
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-3">
              <p className="text-xs text-[#0F1E36]">
                Código enviado a <span className="font-semibold">{phoneInput}</span>.
                Código de prueba:{' '}
                <span
                  data-testid="otp-demo-code"
                  className="font-display font-bold text-[#2B4C7E] tabular-nums"
                >
                  {sentCode}
                </span>
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1">
                  <label htmlFor="otp-code-input" className="sr-only">
                    Código de 6 dígitos
                  </label>
                  <input
                    id="otp-code-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="Ingresa los 6 dígitos"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingStep === 'phone'}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {submittingStep === 'phone' ? 'Guardando...' : 'Confirmar código'}
                </button>
              </div>
            </div>
          )}

          {phoneError && (
            <p role="alert" className="text-xs text-red-700">
              {phoneError}
            </p>
          )}
        </form>
      </section>

      {/* Method 2: ID / Passport */}
      <section id="doc-id_front" className="rounded-2xl border border-[#E2E8F0] bg-white p-6 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
              <IdCard className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#0F1E36]">
                02. Documento de identidad (Cédula o Pasaporte)
              </h3>
              <p className="text-xs text-[#64748B]">
                Foto nítida del documento oficial vigente por ambos lados.
              </p>
            </div>
          </div>
          <StatusIndicator status={docStatus} />
        </div>

        <form onSubmit={handleDocSubmit} noValidate className="mt-5 space-y-4">
          {isDocRejected && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              <strong>Corrección solicitada por administración:</strong>{' '}
              {dbDocNotes?.['id_front'] || 'Por favor adjunta una nueva foto nítida de tu documento.'}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="id-first-name"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Nombres
              </label>
              <input
                id="id-first-name"
                type="text"
                value={firstName}
                disabled={isDocLocked}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Ej. María José"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {docErrors.firstName && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {docErrors.firstName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="id-last-name"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Apellidos
              </label>
              <input
                id="id-last-name"
                type="text"
                value={lastName}
                disabled={isDocLocked}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Ej. González Pérez"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {docErrors.lastName && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {docErrors.lastName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="id-birth-date"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Fecha de nacimiento (mín. 21 años)
              </label>
              <input
                id="id-birth-date"
                type="date"
                value={birthDate}
                disabled={isDocLocked}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {docErrors.birthDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {docErrors.birthDate}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="id-doc-type"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Tipo de documento
              </label>
              <select
                id="id-doc-type"
                value={docType}
                disabled={isDocLocked}
                onChange={(e) =>
                  setDocType(e.target.value as 'Cédula' | 'Pasaporte')
                }
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              >
                <option value="Cédula">Cédula de identidad</option>
                <option value="Pasaporte">Pasaporte</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="id-doc-number"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Número de documento
              </label>
              <input
                id="id-doc-number"
                type="text"
                value={docNumber}
                disabled={isDocLocked}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="Ej. V-19482711"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {docErrors.docNumber && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {docErrors.docNumber}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="id-doc-expiry"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Fecha de vencimiento
              </label>
              <input
                id="id-doc-expiry"
                type="date"
                min={todayISO}
                value={docExpiry}
                disabled={isDocLocked}
                onChange={(e) => setDocExpiry(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {docErrors.expiryDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {docErrors.expiryDate}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="flex-1">
              <label
                htmlFor="id-doc-file"
                className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-dashed text-xs font-medium bg-[#F8FAFC] ${
                  isDocLocked
                    ? 'border-[#CBD5E1] text-[#64748B] cursor-not-allowed opacity-80 pointer-events-none'
                    : 'border-[#94A3B8] hover:border-[#2B4C7E] text-[#0F1E36] cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>
                  {docFile ? `Archivo: ${docFile}` : 'Adjuntar foto o PDF del documento'}
                </span>
              </label>
              <input
                id="id-doc-file"
                type="file"
                disabled={isDocLocked}
                accept="image/*,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setDocFile(file.name);
                    setDocRawFile(file);
                  }
                }}
                className="sr-only"
              />
              {docErrors.fileName && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {docErrors.fileName}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                submittingStep === 'document' ||
                docStatus === 'en_revision' ||
                docStatus === 'verificado'
              }
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                docStatus === 'verificado'
                  ? 'bg-[#E6F9FD] text-[#0086A8] cursor-default'
                  : docStatus === 'en_revision' || submittingStep === 'document'
                    ? 'bg-[#E2E8F0] text-[#64748B] cursor-not-allowed'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white'
              }`}
            >
              {submittingStep === 'document'
                ? 'Enviando...'
                : docStatus === 'verificado'
                  ? 'Aprobado'
                  : docStatus === 'en_revision'
                    ? 'Enviado — En revisión'
                    : isDocRejected
                      ? 'Reenviar documento a validación'
                      : 'Enviar documento a validación'}
            </button>
          </div>
        </form>
      </section>

      {/* Method 3: Driver's License */}
      <section id="doc-license_front" className="rounded-2xl border border-[#E2E8F0] bg-white p-6 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
              <CreditCard className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#0F1E36]">
                03. Licencia de conducir vigente
              </h3>
              <p className="text-xs text-[#64748B]">
                Requerida para conducir cualquier vehículo reservado en RUEDALO.
              </p>
            </div>
          </div>
          <StatusIndicator status={licStatus} />
        </div>

        <form
          onSubmit={handleLicenseSubmit}
          noValidate
          className="mt-5 space-y-4"
        >
          {isLicRejected && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              <strong>Corrección solicitada por administración:</strong>{' '}
              {dbDocNotes?.['license_front'] || 'Por favor adjunta una nueva foto legible de tu licencia.'}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="lic-number"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Número de licencia
              </label>
              <input
                id="lic-number"
                type="text"
                value={licNumber}
                disabled={isLicLocked}
                onChange={(e) => setLicNumber(e.target.value)}
                placeholder="Ej. LIC-19482711"
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {licErrors.licenseNumber && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {licErrors.licenseNumber}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="lic-grade"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Grado / Tipo
              </label>
              <select
                id="lic-grade"
                value={licGrade}
                disabled={isLicLocked}
                onChange={(e) =>
                  setLicGrade(e.target.value as DriverLicenseStep['grade'])
                }
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              >
                <option value="3er grado">3er grado (Particular)</option>
                <option value="4to grado">4to grado</option>
                <option value="5to grado">5to grado</option>
                <option value="Internacional">Licencia internacional</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="lic-expiry"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Vencimiento
              </label>
              <input
                id="lic-expiry"
                type="date"
                min={todayISO}
                value={licExpiry}
                disabled={isLicLocked}
                onChange={(e) => setLicExpiry(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {licErrors.expiryDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {licErrors.expiryDate}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="flex-1">
              <label
                htmlFor="lic-file"
                className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-dashed text-xs font-medium bg-[#F8FAFC] ${
                  isLicLocked
                    ? 'border-[#CBD5E1] text-[#64748B] cursor-not-allowed opacity-80 pointer-events-none'
                    : 'border-[#94A3B8] hover:border-[#2B4C7E] text-[#0F1E36] cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>
                  {licFile ? `Archivo: ${licFile}` : 'Adjuntar foto de licencia vigente'}
                </span>
              </label>
              <input
                id="lic-file"
                type="file"
                disabled={isLicLocked}
                accept="image/*,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setLicFile(file.name);
                    setLicRawFile(file);
                  }
                }}
                className="sr-only"
              />
              {licErrors.fileName && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {licErrors.fileName}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                submittingStep === 'license' ||
                licStatus === 'en_revision' ||
                licStatus === 'verificado'
              }
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                licStatus === 'verificado'
                  ? 'bg-[#E6F9FD] text-[#0086A8] cursor-default'
                  : licStatus === 'en_revision' || submittingStep === 'license'
                    ? 'bg-[#E2E8F0] text-[#64748B] cursor-not-allowed'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white'
              }`}
            >
              {submittingStep === 'license'
                ? 'Enviando...'
                : licStatus === 'verificado'
                  ? 'Aprobado'
                  : licStatus === 'en_revision'
                    ? 'Enviado — En revisión'
                    : isLicRejected
                      ? 'Reenviar licencia a validación'
                      : 'Enviar licencia a validación'}
            </button>
          </div>
        </form>
      </section>

      {/* Method 4: Medical Certificate + Biometric Selfie */}
      <section id="doc-selfie_with_id" className="rounded-2xl border border-[#E2E8F0] bg-white p-6 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
              <Camera className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#0F1E36]">
                04. Certificado médico vial y selfie biométrica
              </h3>
              <p className="text-xs text-[#64748B]">
                Adjunta tu selfie sosteniendo tu documento junto al certificado
                médico vial vigente.
              </p>
            </div>
          </div>
          <StatusIndicator status={selfieStatus} />
        </div>

        <form
          onSubmit={handleMedicalSubmit}
          noValidate
          className="mt-5 space-y-4"
        >
          {isSelfieRejected && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              <strong>Corrección solicitada por administración:</strong>{' '}
              {dbDocNotes?.['selfie_with_id'] || 'Por favor adjunta una nueva selfie y certificado médico vial.'}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="med-number"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Número de certificado médico vial
              </label>
              <input
                id="med-number"
                type="text"
                value={medNumber}
                disabled={isSelfieLocked}
                onChange={(e) => setMedNumber(e.target.value)}
                placeholder={isSelfieLocked ? 'Registrado en expediente' : 'Ej. CM-902418'}
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {medErrors.medicalCertNumber && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {medErrors.medicalCertNumber}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="med-expiry"
                className="block text-xs font-medium text-[#0F1E36]"
              >
                Vencimiento del certificado
              </label>
              <input
                id="med-expiry"
                type="date"
                min={todayISO}
                value={medExpiry}
                disabled={isSelfieLocked}
                onChange={(e) => setMedExpiry(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#475569] disabled:border-[#E2E8F0] disabled:cursor-not-allowed"
              />
              {medErrors.medicalExpiryDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {medErrors.medicalExpiryDate}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="flex-1">
              <label
                htmlFor="selfie-file"
                className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-dashed text-xs font-medium bg-[#F8FAFC] ${
                  isSelfieLocked
                    ? 'border-[#CBD5E1] text-[#64748B] cursor-not-allowed opacity-80 pointer-events-none'
                    : 'border-[#94A3B8] hover:border-[#2B4C7E] text-[#0F1E36] cursor-pointer'
                }`}
              >
                <Camera className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>
                  {selfieFile
                    ? `Selfie cargada: ${selfieFile}`
                    : 'Subir selfie con documento'}
                </span>
              </label>
              <input
                id="selfie-file"
                type="file"
                disabled={isSelfieLocked}
                accept="image/*"
                capture="user"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setSelfieFile(file.name);
                    setSelfieRawFile(file);
                  }
                }}
                className="sr-only"
              />
              {medErrors.selfieFileName && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {medErrors.selfieFileName}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                submittingStep === 'selfie' ||
                selfieStatus === 'en_revision' ||
                selfieStatus === 'verificado'
              }
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selfieStatus === 'verificado'
                  ? 'bg-[#E6F9FD] text-[#0086A8] cursor-default'
                  : selfieStatus === 'en_revision' || submittingStep === 'selfie'
                    ? 'bg-[#E2E8F0] text-[#64748B] cursor-not-allowed'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white'
              }`}
            >
              {submittingStep === 'selfie'
                ? 'Enviando...'
                : selfieStatus === 'verificado'
                  ? 'Aprobado'
                  : selfieStatus === 'en_revision'
                    ? 'Enviado — En revisión'
                    : isSelfieRejected
                      ? 'Reenviar selfie y certificado'
                      : 'Enviar selfie y certificado'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
