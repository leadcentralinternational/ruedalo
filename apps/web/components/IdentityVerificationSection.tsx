'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { calculateAgeFromIsoDate, getLocalTodayIso } from '@ruedalo/types';
import { uploadPrivateKycDocument } from '@/lib/storage-client';
import LiveSelfieCapture from '@/components/LiveSelfieCapture';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Upload,
  IdCard,
  CreditCard,
  Camera,
  FileHeart,
  Car,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import {
  getStatusLabel,
  isAllowedImageFile,
  validateDriverLicense,
  validateIdentityDocument,
  validateIdentitySelfie,
  validateMedicalCert,
  type DriverLicenseStep,
  type IdentityDocumentStep,
  type IdentitySelfieStep,
  type IdentityVerificationState,
  type MedicalCertStep,
  type SelfieCaptureMetadata,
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
  medical_cert_number?: string | null;
  medical_cert_expires_at?: string | null;
  identity_status?: string | null;
  identity_rejection_reason?: string | null;
  driving_status?: string | null;
  driving_rejection_reason?: string | null;
}

interface IdentityVerificationSectionProps {
  identity: IdentityVerificationState;
  dbClient?: DbClientKycSnapshot | null;
  dbIdentityStatus?: string;
  dbDrivingStatus?: string;
  dbDocStatuses?: Record<string, string>;
  dbDocNotes?: Record<string, string | null>;
  dbDocFiles?: Record<string, string>;
  dbDocMetadata?: Record<string, SelfieCaptureMetadata | null>;
  onDocumentUploaded?: () => void;
  onSubmitDocument: (payload: Omit<IdentityDocumentStep, 'status' | 'updatedAt'>) => void;
  onSubmitSelfie: (payload: Omit<IdentitySelfieStep, 'status' | 'updatedAt'>) => void;
  onSubmitLicense: (payload: Omit<DriverLicenseStep, 'status' | 'updatedAt'>) => void;
  onSubmitMedicalCert: (payload: Omit<MedicalCertStep, 'status' | 'updatedAt'>) => void;
}

function StatusIndicator({ status }: { status: VerificationStatus }) {
  if (status === 'verificado') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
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

function StageStatusBadge({ status }: { status?: string }) {
  if (status === 'approved') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
        Aprobado
      </span>
    );
  }
  if (status === 'pending_review') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-semibold">
        En revisión
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold">
        Requiere ajuste
      </span>
    );
  }
  return (
    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-semibold">
      Pendiente
    </span>
  );
}

export default function IdentityVerificationSection({
  identity,
  dbClient,
  dbIdentityStatus,
  dbDrivingStatus,
  dbDocStatuses,
  dbDocNotes,
  dbDocFiles,
  dbDocMetadata,
  onDocumentUploaded,
  onSubmitDocument,
  onSubmitSelfie,
  onSubmitLicense,
  onSubmitMedicalCert,
}: IdentityVerificationSectionProps) {
  const todayISO = getLocalTodayIso();
  const [submittingStep, setSubmittingStep] = useState<
    'document' | 'selfie' | 'license' | 'medical' | null
  >(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const resolveDocStatus = (
    docTypeKey: string,
    stageApproved: boolean,
    localFallback: VerificationStatus
  ): VerificationStatus => {
    const dbStatus = dbDocStatuses?.[docTypeKey];
    if (dbStatus === 'rejected') return 'pendiente';
    if (dbStatus === 'approved') return 'verificado';
    if (dbStatus === 'pending_review') return 'en_revision';
    if (stageApproved) return 'verificado';
    return localFallback;
  };

  const level1Approved = dbIdentityStatus === 'approved';
  const level2Approved = dbDrivingStatus === 'approved';

  const docStatus = resolveDocStatus('id_front', level1Approved, identity.document.status);
  const selfieStatus = resolveDocStatus('selfie_with_id', level1Approved, identity.selfie.status);
  const licFrontStatus = resolveDocStatus('license_front', level2Approved, identity.license.status);
  const licBackStatus = resolveDocStatus('license_back', level2Approved, identity.license.status);
  const medStatus = resolveDocStatus('medical_cert', level2Approved, identity.medicalCert.status);

  const licCombinedStatus: VerificationStatus =
    licFrontStatus === 'verificado' && licBackStatus === 'verificado'
      ? 'verificado'
      : licFrontStatus === 'pendiente' || licBackStatus === 'pendiente'
        ? 'pendiente'
        : 'en_revision';

  const isDocRejected = dbDocStatuses?.['id_front'] === 'rejected';
  const isSelfieRejected = dbDocStatuses?.['selfie_with_id'] === 'rejected';
  const isLicFrontRejected = dbDocStatuses?.['license_front'] === 'rejected';
  const isLicBackRejected = dbDocStatuses?.['license_back'] === 'rejected';
  const isMedRejected = dbDocStatuses?.['medical_cert'] === 'rejected';

  const isDocLocked = docStatus === 'en_revision' || docStatus === 'verificado';
  const isSelfieLocked = selfieStatus === 'en_revision' || selfieStatus === 'verificado';
  const isLicFrontLocked = licFrontStatus === 'en_revision' || licFrontStatus === 'verificado';
  const isLicBackLocked = licBackStatus === 'en_revision' || licBackStatus === 'verificado';
  const isLicAllLocked = isLicFrontLocked && isLicBackLocked;
  const isMedLocked = medStatus === 'en_revision' || medStatus === 'verificado';

  const level1Done = [docStatus !== 'pendiente', selfieStatus !== 'pendiente'].filter(Boolean).length;
  const level2Done = [licCombinedStatus !== 'pendiente', medStatus !== 'pendiente'].filter(Boolean).length;
  const level1Percent = Math.round((level1Done / 2) * 100);
  const level2Percent = Math.round((level2Done / 2) * 100);

  // --- ETAPA 1: 01. Cédula / Pasaporte ---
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

  // --- ETAPA 1: 02. Selfie en vivo ---
  const [selfieFile, setSelfieFile] = useState(
    dbDocFiles?.['selfie_with_id'] ?? identity.selfie.selfieFileName
  );
  const [selfieRawFile, setSelfieRawFile] = useState<File | null>(null);
  const [selfieMetadata, setSelfieMetadata] = useState<SelfieCaptureMetadata | null>(
    dbDocMetadata?.['selfie_with_id'] ?? identity.selfie.metadata ?? null
  );
  const [selfieErrors, setSelfieErrors] = useState<Record<string, string>>({});

  // --- ETAPA 2: 03. Licencia (Frente y Reverso solo imagen) ---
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
  const [licFrontFile, setLicFrontFile] = useState(
    dbDocFiles?.['license_front'] ?? identity.license.fileName
  );
  const [licFrontRawFile, setLicFrontRawFile] = useState<File | null>(null);
  const [licBackFile, setLicBackFile] = useState(
    dbDocFiles?.['license_back'] ?? identity.license.backFileName
  );
  const [licBackRawFile, setLicBackRawFile] = useState<File | null>(null);
  const [licErrors, setLicErrors] = useState<Record<string, string>>({});

  // --- ETAPA 2: 04. Certificado médico vial ---
  const [medNumber, setMedNumber] = useState(
    dbClient?.medical_cert_number ?? identity.medicalCert.medicalCertNumber
  );
  const [medExpiry, setMedExpiry] = useState(
    dbClient?.medical_cert_expires_at ?? identity.medicalCert.medicalExpiryDate
  );
  const [medFile, setMedFile] = useState(
    dbDocFiles?.['medical_cert'] ?? identity.medicalCert.fileName
  );
  const [medRawFile, setMedRawFile] = useState<File | null>(null);
  const [medErrors, setMedErrors] = useState<Record<string, string>>({});

  // Hidratar campos persistidos desde PostgreSQL
  useEffect(() => {
    if (!dbClient) return;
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
        isLicAllLocked || !prev ? dbClient.driver_license_number ?? '' : prev
      );
    }
    if (dbClient.driver_license_grade) {
      const grade = dbClient.driver_license_grade as DriverLicenseStep['grade'];
      setLicGrade((prev) => (isLicAllLocked ? grade : prev || grade));
    }
    if (dbClient.driver_license_expires_at) {
      setLicExpiry((prev) =>
        isLicAllLocked || !prev ? dbClient.driver_license_expires_at ?? '' : prev
      );
    }
    if (dbClient.medical_cert_number) {
      setMedNumber((prev) =>
        isMedLocked || !prev ? dbClient.medical_cert_number ?? '' : prev
      );
    }
    if (dbClient.medical_cert_expires_at) {
      setMedExpiry((prev) =>
        isMedLocked || !prev ? dbClient.medical_cert_expires_at ?? '' : prev
      );
    }
  }, [dbClient, isDocLocked, isLicAllLocked, isMedLocked]);

  useEffect(() => {
    if (!dbDocFiles) return;
    if (dbDocFiles['id_front'] && !isDocRejected && !docRawFile) {
      setDocFile(dbDocFiles['id_front']);
    }
    if (dbDocFiles['selfie_with_id'] && !isSelfieRejected && !selfieRawFile) {
      setSelfieFile(dbDocFiles['selfie_with_id']);
    }
    if (dbDocFiles['license_front'] && !isLicFrontRejected && !licFrontRawFile) {
      setLicFrontFile(dbDocFiles['license_front']);
    }
    if (dbDocFiles['license_back'] && !isLicBackRejected && !licBackRawFile) {
      setLicBackFile(dbDocFiles['license_back']);
    }
    if (dbDocFiles['medical_cert'] && !isMedRejected && !medRawFile) {
      setMedFile(dbDocFiles['medical_cert']);
    }
  }, [
    dbDocFiles,
    isDocRejected,
    isSelfieRejected,
    isLicFrontRejected,
    isLicBackRejected,
    isMedRejected,
    docRawFile,
    selfieRawFile,
    licFrontRawFile,
    licBackRawFile,
    medRawFile,
  ]);

  useEffect(() => {
    if (dbDocMetadata?.['selfie_with_id'] && !isSelfieRejected && !selfieRawFile) {
      setSelfieMetadata(dbDocMetadata['selfie_with_id']);
    }
  }, [dbDocMetadata, isSelfieRejected, selfieRawFile]);

  // Limpiar archivo anterior si el admin solicitó rectificación
  useEffect(() => {
    if (isDocRejected && !docRawFile) setDocFile('');
  }, [isDocRejected, docRawFile]);
  useEffect(() => {
    if (isSelfieRejected && !selfieRawFile) {
      setSelfieFile('');
      setSelfieMetadata(null);
    }
  }, [isSelfieRejected, selfieRawFile]);
  useEffect(() => {
    if (isLicFrontRejected && !licFrontRawFile) setLicFrontFile('');
  }, [isLicFrontRejected, licFrontRawFile]);
  useEffect(() => {
    if (isLicBackRejected && !licBackRawFile) setLicBackFile('');
  }, [isLicBackRejected, licBackRawFile]);
  useEffect(() => {
    if (isMedRejected && !medRawFile) setMedFile('');
  }, [isMedRejected, medRawFile]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((curr) => (curr === msg ? null : curr)), 6000);
  };

  // --- SUBMIT HANDLER: NIVEL 1 · 01. CÉDULA ---
  const handleDocumentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateIdentityDocument({
      docNumber,
      expiryDate: docExpiry,
      fileName: docFile,
    });
    if (firstName.trim().length < 2) {
      errs.firstName = 'Ingresa tus nombres tal como aparecen en tu documento.';
    }
    if (lastName.trim().length < 2) {
      errs.lastName = 'Ingresa tus apellidos tal como aparecen en tu documento.';
    }
    if (!birthDate) {
      errs.birthDate = 'Indica tu fecha de nacimiento.';
    } else {
      const age = calculateAgeFromIsoDate(birthDate);
      if (Number.isNaN(age) || age < 21) {
        errs.birthDate = 'Debes ser mayor de 21 años para operar en RUEDALO.';
      }
    }
    if (!docRawFile) {
      errs.fileName = 'Adjunta el archivo real (imagen o PDF) de tu documento.';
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
        setDocErrors({ fileName: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
        return;
      }
      const composedFullName = `${firstName.trim()} ${lastName.trim()}`.trim();
      const { error: clientUpdErr } = await supabase
        .from('clients')
        .update({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: composedFullName,
          birth_date: birthDate,
          national_id_type: docType === 'Pasaporte' ? 'P' : 'V',
          national_id_number: docNumber.trim(),
          national_id_expires_at: docExpiry,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.user.id);
      if (clientUpdErr) throw new Error(clientUpdErr.message);

      await uploadPrivateKycDocument({
        userId: data.user.id,
        docType: 'id_front',
        file: docRawFile!,
        expiresAt: docExpiry,
      });

      onSubmitDocument({
        docType,
        docNumber: docNumber.trim(),
        expiryDate: docExpiry,
        fileName: docFile,
      });
      setDocRawFile(null);
      onDocumentUploaded?.();
      showToast('Documento de identidad (Nivel 1) enviado a revisión.');
    } catch (err) {
      setDocErrors({
        fileName: err instanceof Error ? err.message : 'Error subiendo documento.',
      });
    } finally {
      setSubmittingStep(null);
    }
  };

  // --- SUBMIT HANDLER: NIVEL 1 · 02. SELFIE EN VIVO ---
  const handleSelfieSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateIdentitySelfie({
      selfieFileName: selfieFile,
      metadata: selfieMetadata,
    });
    if (!selfieRawFile || !selfieMetadata) {
      errs.selfieFileName =
        'Debes activar la cámara y tomar la selfie en vivo sosteniendo tu cédula.';
    }
    if (Object.keys(errs).length > 0) {
      setSelfieErrors(errs);
      return;
    }
    setSelfieErrors({});
    setSubmittingStep('selfie');
    try {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        setSelfieErrors({ selfieFileName: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
        return;
      }

      await uploadPrivateKycDocument({
        userId: data.user.id,
        docType: 'selfie_with_id',
        file: selfieRawFile!,
        metadataJson: selfieMetadata as unknown as Record<string, unknown>,
      });

      onSubmitSelfie({
        selfieFileName: selfieFile,
        metadata: selfieMetadata!,
      });
      setSelfieRawFile(null);
      onDocumentUploaded?.();
      showToast('Selfie en vivo (Nivel 1) enviada con metadatos de fecha y hora.');
    } catch (err) {
      setSelfieErrors({
        selfieFileName: err instanceof Error ? err.message : 'Error subiendo selfie en vivo.',
      });
    } finally {
      setSubmittingStep(null);
    }
  };

  // --- SUBMIT HANDLER: NIVEL 2 · 03. LICENCIA AMBOS LADOS (SOLO IMAGEN) ---
  const handleLicenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const needFrontUpload = !isLicFrontLocked;
    const needBackUpload = !isLicBackLocked;

    const errs = validateDriverLicense({
      licenseNumber: licNumber,
      expiryDate: licExpiry,
      fileName: isLicFrontLocked ? licFrontFile || 'aprobado.jpg' : licFrontFile,
      backFileName: isLicBackLocked ? licBackFile || 'aprobado.jpg' : licBackFile,
      frontMimeType: licFrontRawFile?.type,
      backMimeType: licBackRawFile?.type,
    });

    if (needFrontUpload && !licFrontRawFile) {
      errs.fileName = 'Adjunta la imagen frontal de tu licencia (JPG, PNG o WebP, no PDF).';
    }
    if (needBackUpload && !licBackRawFile) {
      errs.backFileName = 'Adjunta la imagen del reverso de tu licencia (JPG, PNG o WebP, no PDF).';
    }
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
        setLicErrors({ fileName: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
        return;
      }

      const { error: licUpdErr } = await supabase
        .from('clients')
        .update({
          driver_license_number: licNumber.trim(),
          driver_license_grade: licGrade,
          driver_license_expires_at: licExpiry,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.user.id);
      if (licUpdErr) throw new Error(licUpdErr.message);

      if (needFrontUpload && licFrontRawFile) {
        await uploadPrivateKycDocument({
          userId: data.user.id,
          docType: 'license_front',
          file: licFrontRawFile,
          expiresAt: licExpiry,
        });
      }
      if (needBackUpload && licBackRawFile) {
        await uploadPrivateKycDocument({
          userId: data.user.id,
          docType: 'license_back',
          file: licBackRawFile,
          expiresAt: licExpiry,
        });
      }

      onSubmitLicense({
        licenseNumber: licNumber.trim(),
        grade: licGrade,
        expiryDate: licExpiry,
        fileName: licFrontFile,
        backFileName: licBackFile,
      });
      setLicFrontRawFile(null);
      setLicBackRawFile(null);
      onDocumentUploaded?.();
      showToast('Licencia de conducir (ambos lados · Nivel 2) enviada a revisión.');
    } catch (err) {
      setLicErrors({
        fileName: err instanceof Error ? err.message : 'Error subiendo licencia.',
      });
    } finally {
      setSubmittingStep(null);
    }
  };

  // --- SUBMIT HANDLER: NIVEL 2 · 04. CERTIFICADO MÉDICO VIAL ---
  const handleMedicalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateMedicalCert({
      medicalCertNumber: medNumber,
      medicalExpiryDate: medExpiry,
      fileName: medFile,
    });
    if (!medRawFile) {
      errs.fileName = 'Adjunta el archivo de tu certificado médico vial vigente.';
    }
    if (Object.keys(errs).length > 0) {
      setMedErrors(errs);
      return;
    }
    setMedErrors({});
    setSubmittingStep('medical');
    try {
      const supabase = createBrowserSupabaseClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        setMedErrors({ fileName: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
        return;
      }

      const { error: medUpdErr } = await supabase
        .from('clients')
        .update({
          medical_cert_number: medNumber.trim(),
          medical_cert_expires_at: medExpiry,
          updated_at: new Date().toISOString(),
        })
        .eq('id', data.user.id);
      if (medUpdErr) throw new Error(medUpdErr.message);

      await uploadPrivateKycDocument({
        userId: data.user.id,
        docType: 'medical_cert',
        file: medRawFile!,
        expiresAt: medExpiry,
      });

      onSubmitMedicalCert({
        medicalCertNumber: medNumber.trim(),
        medicalExpiryDate: medExpiry,
        fileName: medFile,
      });
      setMedRawFile(null);
      onDocumentUploaded?.();
      showToast('Certificado médico vial (Nivel 2) enviado a revisión.');
    } catch (err) {
      setMedErrors({
        fileName: err instanceof Error ? err.message : 'Error subiendo certificado médico.',
      });
    } finally {
      setSubmittingStep(null);
    }
  };

  return (
    <div className="space-y-8">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 max-w-md rounded-xl border border-[#00B4D8]/60 bg-[#0F1E36] text-white px-4 py-3 shadow-xl flex items-center gap-3 text-xs font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-[#00B4D8] shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Resumen visual de 2 Etapas Independientes */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0086A8]">
                Etapa 1 · Nivel 1 (Anfitrión)
              </p>
              <h2 className="font-display text-base font-bold text-[#0F1E36] mt-0.5">
                Validación de Identidad
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Solo Cédula/Pasaporte + Selfie en vivo. <strong>Habilita publicar vehículos</strong>.
              </p>
            </div>
            <StageStatusBadge status={dbIdentityStatus} />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-semibold text-[#0F1E36] tabular-nums">
              <span>{level1Done} de 2 requisitos enviados</span>
              <span>{level1Approved ? '100%' : `${level1Percent}%`}</span>
            </div>
            <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
              <div
                style={{ width: `${level1Approved ? 100 : Math.max(4, level1Percent)}%` }}
                className={`h-full rounded-full transition-all duration-300 ${
                  level1Approved ? 'bg-emerald-500' : 'bg-[#00B4D8]'
                }`}
              />
            </div>
          </div>
          {level1Approved && (
            <Link
              href="/publicar"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0086A8] hover:text-[#0F1E36]"
            >
              <Car className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ya puedes publicar tu vehículo</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#2B4C7E]">
                Etapa 2 · Nivel 2 (Conductor)
              </p>
              <h2 className="font-display text-base font-bold text-[#0F1E36] mt-0.5">
                Validación de Conducción
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Licencia (ambos lados) + Certificado médico vial.{' '}
                <strong>Habilita alquilar vehículos</strong>.
              </p>
            </div>
            <StageStatusBadge status={dbDrivingStatus} />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-semibold text-[#0F1E36] tabular-nums">
              <span>{level2Done} de 2 requisitos enviados</span>
              <span>{level2Approved ? '100%' : `${level2Percent}%`}</span>
            </div>
            <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
              <div
                style={{ width: `${level2Approved ? 100 : Math.max(4, level2Percent)}%` }}
                className={`h-full rounded-full transition-all duration-300 ${
                  level2Approved ? 'bg-emerald-500' : 'bg-[#2B4C7E]'
                }`}
              />
            </div>
          </div>
          {!level2Approved && (
            <p className="text-[11px] text-[#64748B]">
              Si solo vas a publicar tu carro, puedes completar esta etapa más adelante.
            </p>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* ETAPA 1 — NIVEL 1: IDENTIDAD (HABILITA PUBLICAR CARROS)              */}
      {/* ==================================================================== */}
      <section id="nivel-1" className="space-y-4 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0086A8]" aria-hidden="true" />
            <div>
              <h3 className="font-display text-lg font-bold text-[#0F1E36]">
                Etapa 1 — Validación de Identidad (Nivel 1)
              </h3>
              <p className="text-xs text-[#64748B]">
                Completa estos 2 pasos para habilitar la publicación de vehículos en RUEDALO.
              </p>
            </div>
          </div>
          <StageStatusBadge status={dbIdentityStatus} />
        </div>

        {/* 01. Cédula / Pasaporte */}
        <form
          id="doc-id_front"
          onSubmit={handleDocumentSubmit}
          noValidate
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 space-y-4 scroll-mt-24"
        >
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F1E36] shrink-0">
                <IdCard className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[#0F1E36]">
                  01. Documento de identidad (Cédula o Pasaporte)
                </h4>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Foto nítida o PDF del documento oficial vigente.
                </p>
              </div>
            </div>
            <StatusIndicator status={docStatus} />
          </div>

          {isDocRejected && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              <p className="font-semibold">Actualización solicitada por el administrador:</p>
              <p className="mt-0.5">
                {dbDocNotes?.['id_front'] || 'Por favor vuelve a cargar un documento vigente y legible.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="id-first-name" className="block text-xs font-medium text-[#0F1E36]">
                Nombres
              </label>
              <input
                id="id-first-name"
                type="text"
                disabled={isDocLocked}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Ej. María José"
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {docErrors.firstName && (
                <p role="alert" className="mt-1 text-xs text-red-700">{docErrors.firstName}</p>
              )}
            </div>

            <div>
              <label htmlFor="id-last-name" className="block text-xs font-medium text-[#0F1E36]">
                Apellidos
              </label>
              <input
                id="id-last-name"
                type="text"
                disabled={isDocLocked}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Ej. González Pérez"
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {docErrors.lastName && (
                <p role="alert" className="mt-1 text-xs text-red-700">{docErrors.lastName}</p>
              )}
            </div>

            <div>
              <label htmlFor="id-birth-date" className="block text-xs font-medium text-[#0F1E36]">
                Fecha de nacimiento (mín. 21 años)
              </label>
              <input
                id="id-birth-date"
                type="date"
                disabled={isDocLocked}
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {docErrors.birthDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">{docErrors.birthDate}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="id-doc-type" className="block text-xs font-medium text-[#0F1E36]">
                Tipo de documento
              </label>
              <select
                id="id-doc-type"
                disabled={isDocLocked}
                value={docType}
                onChange={(e) => setDocType(e.target.value as 'Cédula' | 'Pasaporte')}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              >
                <option value="Cédula">Cédula de identidad</option>
                <option value="Pasaporte">Pasaporte</option>
              </select>
            </div>

            <div>
              <label htmlFor="id-doc-number" className="block text-xs font-medium text-[#0F1E36]">
                Número de documento
              </label>
              <input
                id="id-doc-number"
                type="text"
                disabled={isDocLocked}
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="Ej. V-19482711"
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {docErrors.docNumber && (
                <p role="alert" className="mt-1 text-xs text-red-700">{docErrors.docNumber}</p>
              )}
            </div>

            <div>
              <label htmlFor="id-doc-expiry" className="block text-xs font-medium text-[#0F1E36]">
                Fecha de vencimiento
              </label>
              <input
                id="id-doc-expiry"
                type="date"
                min={todayISO}
                disabled={isDocLocked}
                value={docExpiry}
                onChange={(e) => setDocExpiry(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {docErrors.expiryDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">{docErrors.expiryDate}</p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div>
              <label
                htmlFor="id-doc-file"
                className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-dashed text-xs font-medium transition-colors ${
                  isDocLocked
                    ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] cursor-not-allowed'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2B4C7E] text-[#0F1E36] cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>{docFile ? `Archivo: ${docFile}` : 'Adjuntar foto o PDF del documento'}</span>
              </label>
              <input
                id="id-doc-file"
                type="file"
                accept="image/*,.pdf"
                disabled={isDocLocked}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setDocRawFile(file);
                  setDocFile(file ? file.name : '');
                }}
                className="sr-only"
              />
              {docErrors.fileName && (
                <p role="alert" className="mt-1 text-xs text-red-700">{docErrors.fileName}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submittingStep === 'document' || isDocLocked}
              className={`min-h-[42px] px-5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                docStatus === 'verificado'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                  : docStatus === 'en_revision'
                    ? 'bg-[#E2E8F0] text-[#475569] cursor-not-allowed'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white disabled:opacity-60'
              }`}
            >
              {submittingStep === 'document'
                ? 'Enviando...'
                : docStatus === 'verificado'
                  ? 'Aprobado'
                  : docStatus === 'en_revision'
                    ? 'Enviado (en revisión)'
                    : isDocRejected
                      ? 'Reenviar documento'
                      : 'Enviar documento'}
            </button>
          </div>
        </form>

        {/* 02. Selfie en vivo sosteniendo Cédula (SOLO CÁMARA, CON METADATOS) */}
        <form
          id="doc-selfie_with_id"
          onSubmit={handleSelfieSubmit}
          noValidate
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 space-y-4 scroll-mt-24"
        >
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F1E36] shrink-0">
                <Camera className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[#0F1E36]">
                  02. Selfie en vivo sosteniendo tu documento de identidad
                </h4>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Tómala en caliente con la cámara del dispositivo. No se permiten fotos cargadas
                  desde la galería; se capturan metadatos automáticos de fecha y hora.
                </p>
              </div>
            </div>
            <StatusIndicator status={selfieStatus} />
          </div>

          {isSelfieRejected && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              <p className="font-semibold">Actualización solicitada por el administrador:</p>
              <p className="mt-0.5">
                {dbDocNotes?.['selfie_with_id'] ||
                  'Por favor vuelve a tomar tu selfie en vivo sosteniendo el documento de forma legible.'}
              </p>
            </div>
          )}

          <LiveSelfieCapture
            disabled={isSelfieLocked}
            capturedFileName={selfieFile}
            capturedMetadata={selfieMetadata}
            onCapture={({ file, metadata }) => {
              setSelfieRawFile(file);
              setSelfieFile(file.name);
              setSelfieMetadata(metadata);
              setSelfieErrors({});
            }}
          />

          {selfieErrors.selfieFileName && (
            <p role="alert" className="text-xs text-red-700 font-medium">
              {selfieErrors.selfieFileName}
            </p>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={submittingStep === 'selfie' || isSelfieLocked}
              className={`min-h-[42px] px-5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selfieStatus === 'verificado'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                  : selfieStatus === 'en_revision'
                    ? 'bg-[#E2E8F0] text-[#475569] cursor-not-allowed'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white disabled:opacity-60'
              }`}
            >
              {submittingStep === 'selfie'
                ? 'Enviando selfie...'
                : selfieStatus === 'verificado'
                  ? 'Aprobado'
                  : selfieStatus === 'en_revision'
                    ? 'Enviado (en revisión)'
                    : isSelfieRejected
                      ? 'Reenviar selfie en vivo'
                      : 'Enviar selfie en vivo'}
            </button>
          </div>
        </form>
      </section>

      {/* ==================================================================== */}
      {/* ETAPA 2 — NIVEL 2: CONDUCCIÓN (HABILITA ALQUILAR VEHÍCULOS)          */}
      {/* ==================================================================== */}
      <section id="nivel-2" className="space-y-4 scroll-mt-24 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#2B4C7E]" aria-hidden="true" />
            <div>
              <h3 className="font-display text-lg font-bold text-[#0F1E36]">
                Etapa 2 — Validación de Conducción (Nivel 2)
              </h3>
              <p className="text-xs text-[#64748B]">
                Requerida únicamente para <strong>alquilar y reservar vehículos</strong>. Si solo
                deseas publicar como anfitrión, no necesitas completarla.
              </p>
            </div>
          </div>
          <StageStatusBadge status={dbDrivingStatus} />
        </div>

        {/* 03. Licencia de conducir vigente (Frente y Reverso · SOLO IMAGEN) */}
        <form
          id="doc-license_front"
          onSubmit={handleLicenseSubmit}
          noValidate
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 space-y-4 scroll-mt-24"
        >
          <div id="doc-license_back" className="flex items-start justify-between gap-4 pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F1E36] shrink-0">
                <CreditCard className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[#0F1E36]">
                  03. Licencia de conducir vigente (Frontal y Reverso)
                </h4>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Adjunta <strong>ambos lados</strong> en formato de imagen (JPG, PNG o WebP).{' '}
                  <strong>No se aceptan archivos PDF.</strong>
                </p>
              </div>
            </div>
            <StatusIndicator status={licCombinedStatus} />
          </div>

          {(isLicFrontRejected || isLicBackRejected) && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 space-y-1">
              <p className="font-semibold">Actualización solicitada por el administrador:</p>
              {isLicFrontRejected && (
                <p>
                  <strong>Frontal:</strong>{' '}
                  {dbDocNotes?.['license_front'] || 'Sube nuevamente la foto frontal legible.'}
                </p>
              )}
              {isLicBackRejected && (
                <p>
                  <strong>Reverso:</strong>{' '}
                  {dbDocNotes?.['license_back'] || 'Sube nuevamente la foto del reverso legible.'}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="lic-number" className="block text-xs font-medium text-[#0F1E36]">
                Número de licencia
              </label>
              <input
                id="lic-number"
                type="text"
                disabled={isLicAllLocked}
                value={licNumber}
                onChange={(e) => setLicNumber(e.target.value)}
                placeholder="Ej. LIC-19482711"
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {licErrors.licenseNumber && (
                <p role="alert" className="mt-1 text-xs text-red-700">{licErrors.licenseNumber}</p>
              )}
            </div>

            <div>
              <label htmlFor="lic-grade" className="block text-xs font-medium text-[#0F1E36]">
                Grado / Tipo
              </label>
              <select
                id="lic-grade"
                disabled={isLicAllLocked}
                value={licGrade}
                onChange={(e) => setLicGrade(e.target.value as DriverLicenseStep['grade'])}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              >
                <option value="3er grado">3er grado (Particular)</option>
                <option value="4to grado">4to grado</option>
                <option value="5to grado">5to grado</option>
                <option value="Internacional">Permiso internacional</option>
              </select>
            </div>

            <div>
              <label htmlFor="lic-expiry" className="block text-xs font-medium text-[#0F1E36]">
                Fecha de vencimiento
              </label>
              <input
                id="lic-expiry"
                type="date"
                min={todayISO}
                disabled={isLicAllLocked}
                value={licExpiry}
                onChange={(e) => setLicExpiry(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {licErrors.expiryDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">{licErrors.expiryDate}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {/* Frontal */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#0F1E36]">Foto Frontal (solo imagen)</span>
                <StatusIndicator status={licFrontStatus} />
              </div>
              <label
                htmlFor="lic-front-file"
                className={`flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg border border-dashed text-xs font-medium transition-colors ${
                  isLicFrontLocked
                    ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] cursor-not-allowed'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2B4C7E] text-[#0F1E36] cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4 text-[#2B4C7E] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {licFrontFile ? `Frontal: ${licFrontFile}` : 'Subir foto frontal (JPG, PNG, WebP)'}
                </span>
              </label>
              <input
                id="lic-front-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={isLicFrontLocked}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file && !isAllowedImageFile(file.name, file.type)) {
                    setLicErrors((prev) => ({
                      ...prev,
                      fileName: 'Solo se permiten imágenes (JPG, PNG o WebP). No se acepta PDF.',
                    }));
                    setLicFrontRawFile(null);
                    setLicFrontFile('');
                    return;
                  }
                  setLicFrontRawFile(file);
                  setLicFrontFile(file ? file.name : '');
                  setLicErrors((prev) => {
                    const next = { ...prev };
                    delete next.fileName;
                    return next;
                  });
                }}
                className="sr-only"
              />
              {licErrors.fileName && (
                <p role="alert" className="text-xs text-red-700">{licErrors.fileName}</p>
              )}
            </div>

            {/* Reverso */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#0F1E36]">Foto Reverso (solo imagen)</span>
                <StatusIndicator status={licBackStatus} />
              </div>
              <label
                htmlFor="lic-back-file"
                className={`flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg border border-dashed text-xs font-medium transition-colors ${
                  isLicBackLocked
                    ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] cursor-not-allowed'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2B4C7E] text-[#0F1E36] cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4 text-[#2B4C7E] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {licBackFile ? `Reverso: ${licBackFile}` : 'Subir foto reverso (JPG, PNG, WebP)'}
                </span>
              </label>
              <input
                id="lic-back-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={isLicBackLocked}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file && !isAllowedImageFile(file.name, file.type)) {
                    setLicErrors((prev) => ({
                      ...prev,
                      backFileName: 'Solo se permiten imágenes (JPG, PNG o WebP). No se acepta PDF.',
                    }));
                    setLicBackRawFile(null);
                    setLicBackFile('');
                    return;
                  }
                  setLicBackRawFile(file);
                  setLicBackFile(file ? file.name : '');
                  setLicErrors((prev) => {
                    const next = { ...prev };
                    delete next.backFileName;
                    return next;
                  });
                }}
                className="sr-only"
              />
              {licErrors.backFileName && (
                <p role="alert" className="text-xs text-red-700">{licErrors.backFileName}</p>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={submittingStep === 'license' || isLicAllLocked}
              className={`min-h-[42px] px-5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                licCombinedStatus === 'verificado'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                  : isLicAllLocked
                    ? 'bg-[#E2E8F0] text-[#475569] cursor-not-allowed'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white disabled:opacity-60'
              }`}
            >
              {submittingStep === 'license'
                ? 'Enviando...'
                : licCombinedStatus === 'verificado'
                  ? 'Aprobado'
                  : isLicAllLocked
                    ? 'Enviado (en revisión)'
                    : isLicFrontRejected || isLicBackRejected
                      ? 'Reenviar licencia'
                      : 'Enviar licencia (ambos lados)'}
            </button>
          </div>
        </form>

        {/* 04. Certificado médico vial vigente */}
        <form
          id="doc-medical_cert"
          onSubmit={handleMedicalSubmit}
          noValidate
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 space-y-4 scroll-mt-24"
        >
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F1E36] shrink-0">
                <FileHeart className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[#0F1E36]">
                  04. Certificado médico vial vigente
                </h4>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Requisito vial vigente para habilitar el alquiler de vehículos.
                </p>
              </div>
            </div>
            <StatusIndicator status={medStatus} />
          </div>

          {isMedRejected && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
              <p className="font-semibold">Actualización solicitada por el administrador:</p>
              <p className="mt-0.5">
                {dbDocNotes?.['medical_cert'] || 'Por favor sube un certificado médico vial vigente y legible.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="med-number" className="block text-xs font-medium text-[#0F1E36]">
                Número de certificado médico
              </label>
              <input
                id="med-number"
                type="text"
                disabled={isMedLocked}
                value={medNumber}
                onChange={(e) => setMedNumber(e.target.value)}
                placeholder="Ej. CMV-88412"
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {medErrors.medicalCertNumber && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {medErrors.medicalCertNumber}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="med-expiry" className="block text-xs font-medium text-[#0F1E36]">
                Fecha de vencimiento
              </label>
              <input
                id="med-expiry"
                type="date"
                min={todayISO}
                disabled={isMedLocked}
                value={medExpiry}
                onChange={(e) => setMedExpiry(e.target.value)}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg tabular-nums focus:outline-none focus:border-[#2B4C7E] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
              {medErrors.medicalExpiryDate && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {medErrors.medicalExpiryDate}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div>
              <label
                htmlFor="med-file"
                className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-dashed text-xs font-medium transition-colors ${
                  isMedLocked
                    ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] cursor-not-allowed'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2B4C7E] text-[#0F1E36] cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
                <span>{medFile ? `Archivo: ${medFile}` : 'Adjuntar certificado médico (imagen o PDF)'}</span>
              </label>
              <input
                id="med-file"
                type="file"
                accept="image/*,.pdf"
                disabled={isMedLocked}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setMedRawFile(file);
                  setMedFile(file ? file.name : '');
                }}
                className="sr-only"
              />
              {medErrors.fileName && (
                <p role="alert" className="mt-1 text-xs text-red-700">{medErrors.fileName}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submittingStep === 'medical' || isMedLocked}
              className={`min-h-[42px] px-5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                medStatus === 'verificado'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                  : medStatus === 'en_revision'
                    ? 'bg-[#E2E8F0] text-[#475569] cursor-not-allowed'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white disabled:opacity-60'
              }`}
            >
              {submittingStep === 'medical'
                ? 'Enviando...'
                : medStatus === 'verificado'
                  ? 'Aprobado'
                  : medStatus === 'en_revision'
                    ? 'Enviado (en revisión)'
                    : isMedRejected
                      ? 'Reenviar certificado'
                      : 'Enviar certificado médico'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
