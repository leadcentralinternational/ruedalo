'use client';

import { createBrowserSupabaseClient } from '@ruedalo/db';
import { SUPABASE_PRIVATE_BUCKETS } from '@ruedalo/types';

export type KycDocType =
  | 'id_front'
  | 'id_back'
  | 'license_front'
  | 'license_back'
  | 'selfie_with_id'
  | 'medical_cert';

const LEVEL1_DOC_TYPES: KycDocType[] = ['id_front', 'id_back', 'selfie_with_id'];

/**
 * Sube un documento sensible KYC directamente desde el navegador hacia el bucket
 * privado de Supabase Storage bajo /{userId}/..., sin pasar por servidores de Vercel.
 */
export async function uploadPrivateKycDocument(params: {
  userId: string;
  docType: KycDocType;
  file: File;
  expiresAt?: string;
  metadataJson?: Record<string, unknown>;
}): Promise<{ storagePath: string }> {
  const supabase = createBrowserSupabaseClient();
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${params.userId}/${params.docType}-${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_PRIVATE_BUCKETS.KYC)
    .upload(storagePath, params.file, {
      cacheControl: '3600',
      upsert: false,
      contentType: params.file.type || 'application/octet-stream',
    });

  if (uploadError) {
    throw new Error(`Error subiendo documento KYC: ${uploadError.message}`);
  }

  const { error: insertError } = await supabase.from('kyc_documents').insert({
    user_id: params.userId,
    doc_type: params.docType,
    storage_path: storagePath,
    expires_at: params.expiresAt || null,
    metadata_json: (params.metadataJson ?? null) as import('@ruedalo/db').Json | null,
    status: 'pending_review',
  });

  if (insertError) {
    throw new Error(`Error registrando documento KYC: ${insertError.message}`);
  }

  // Actualizar únicamente el nivel correspondiente (sin degradar el otro nivel si ya está aprobado)
  const { data: currClient } = await supabase
    .from('clients')
    .select('identity_status, driving_status, kyc_status')
    .eq('id', params.userId)
    .maybeSingle();

  const isLevel1 = LEVEL1_DOC_TYPES.includes(params.docType);
  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (isLevel1) {
    if (!currClient || currClient.identity_status === 'not_submitted' || currClient.identity_status === 'rejected') {
      updatePayload.identity_status = 'pending_review';
    }
  } else {
    if (!currClient || currClient.driving_status === 'not_submitted' || currClient.driving_status === 'rejected') {
      updatePayload.driving_status = 'pending_review';
    }
  }

  if (!currClient || currClient.kyc_status === 'not_submitted' || currClient.kyc_status === 'rejected') {
    updatePayload.kyc_status = 'pending_review';
  }

  await supabase
    .from('clients')
    .update(updatePayload)
    .eq('id', params.userId);

  return { storagePath };
}

/**
 * Sube un documento sensible KYV (título de propiedad, RCV/póliza) directamente
 * al bucket privado kyv-documents bajo /{userId}/{vehicleId}/...
 */
export async function uploadPrivateKyvDocument(params: {
  userId: string;
  vehicleId: string;
  docType: 'ownership_title' | 'rcv_policy';
  file: File;
}): Promise<{ storagePath: string }> {
  const supabase = createBrowserSupabaseClient();
  const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${params.userId}/${params.vehicleId}/${params.docType}-${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_PRIVATE_BUCKETS.KYV)
    .upload(storagePath, params.file, {
      cacheControl: '3600',
      upsert: false,
      contentType: params.file.type || 'application/octet-stream',
    });

  if (uploadError) {
    throw new Error(`Error subiendo documento KYV: ${uploadError.message}`);
  }

  const { error: insertError } = await supabase.from('vehicle_documents').insert({
    vehicle_id: params.vehicleId,
    doc_type: params.docType,
    storage_path: storagePath,
    status: 'pending_review',
  });

  if (insertError) {
    throw new Error(`Error registrando documento KYV: ${insertError.message}`);
  }

  return { storagePath };
}

/**
 * Optimiza imágenes grandes antes de subirlas (máx. 1600px, calidad WebP/JPEG ~82%)
 * para acelerar drásticamente tanto la carga como la descarga en el catálogo.
 */
async function compressImageForUpload(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<File> {
  if (
    typeof window === 'undefined' ||
    !file.type.startsWith('image/') ||
    file.size < 220 * 1024
  ) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const targetType = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetType, quality)
    );
    if (!blob || blob.size >= file.size) return file;

    const ext = targetType === 'image/webp' ? '.webp' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}${ext}`, { type: targetType });
  } catch {
    return file;
  }
}

/**
 * Sube el comprobante de pago directamente al bucket privado payment-receipts.
 */
export async function uploadPaymentReceipt(params: {
  userId: string;
  bookingCode: string;
  file: File;
}): Promise<{ storagePath: string }> {
  const supabase = createBrowserSupabaseClient();
  const optimizedFile = await compressImageForUpload(params.file, 1600, 0.84);
  const safeName = optimizedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${params.userId}/${params.bookingCode}-${Date.now()}-${safeName}`;

  const { error } = await supabase.storage
    .from(SUPABASE_PRIVATE_BUCKETS.PAYMENT_RECEIPTS)
    .upload(storagePath, optimizedFile, {
      cacheControl: '3600',
      upsert: false,
      contentType: optimizedFile.type || 'image/jpeg',
    });

  if (error) {
    throw new Error(`Error subiendo comprobante: ${error.message}`);
  }

  return { storagePath };
}

/**
 * Sube una foto capturada con la cámara web para Check-in / Check-out
 * al bucket privado trip-inspections bajo /{userId}/...
 */
export async function uploadInspectionCameraPhoto(params: {
  userId: string;
  bookingId: string;
  kind: 'check_in' | 'check_out';
  angle: string;
  blob: Blob;
}): Promise<{ storagePath: string }> {
  const supabase = createBrowserSupabaseClient();
  const storagePath = `${params.userId}/${params.bookingId}/${params.kind}-${params.angle}-${Date.now()}.jpg`;

  const { error } = await supabase.storage
    .from(SUPABASE_PRIVATE_BUCKETS.TRIP_INSPECTIONS)
    .upload(storagePath, params.blob, {
      cacheControl: '3600',
      upsert: false,
      contentType: 'image/jpeg',
    });

  if (error) {
    throw new Error(`Error subiendo foto de inspección: ${error.message}`);
  }

  return { storagePath };
}

/**
 * Solicita una Presigned PUT URL y sube la foto del vehículo directamente a Cloudflare R2.
 */
export async function uploadVehiclePhotoToR2(params: {
  vehicleId: string;
  file: File;
}): Promise<{ objectKey: string; publicUrl: string }> {
  const optimizedFile = await compressImageForUpload(params.file, 1600, 0.82);

  const presignRes = await fetch('/api/storage/r2-presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: optimizedFile.name,
      contentType: optimizedFile.type || 'image/jpeg',
      vehicleId: params.vehicleId,
    }),
  });

  const presignData = (await presignRes.json()) as {
    ok: boolean;
    uploadUrl?: string;
    objectKey?: string;
    publicUrl?: string;
    error?: string;
  };

  if (!presignRes.ok || !presignData.ok || !presignData.uploadUrl || !presignData.objectKey) {
    throw new Error(presignData.error ?? 'No se pudo generar URL de subida R2');
  }

  const putRes = await fetch(presignData.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': optimizedFile.type || 'image/jpeg' },
    body: optimizedFile,
  });

  if (!putRes.ok) {
    throw new Error(`Error subiendo foto a Cloudflare R2 (HTTP ${putRes.status})`);
  }

  return {
    objectKey: presignData.objectKey,
    publicUrl:
      presignData.publicUrl ?? `/api/storage/r2-image/${presignData.objectKey}`,
  };
}

/**
 * Elimina una foto de vehículo de Cloudflare R2 cuando el anfitrión la remueve al editar.
 */
export async function deleteVehiclePhotoFromR2(objectKey: string): Promise<void> {
  const res = await fetch('/api/storage/r2-object', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ objectKey }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `No se pudo eliminar la imagen en R2 (HTTP ${res.status})`);
  }
}
