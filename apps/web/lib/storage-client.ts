'use client';

import { createBrowserSupabaseClient } from '@ruedalo/db';
import { SUPABASE_PRIVATE_BUCKETS } from '@ruedalo/types';

export type KycDocType =
  | 'id_front'
  | 'id_back'
  | 'license_front'
  | 'license_back'
  | 'selfie_with_id';

/**
 * Sube un documento sensible KYC directamente desde el navegador hacia el bucket
 * privado de Supabase Storage bajo /{userId}/..., sin pasar por servidores de Vercel.
 */
export async function uploadPrivateKycDocument(params: {
  userId: string;
  docType: KycDocType;
  file: File;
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
    status: 'pending_review',
  });

  if (insertError) {
    throw new Error(`Error registrando documento KYC: ${insertError.message}`);
  }

  await supabase
    .from('profiles')
    .update({ kyc_status: 'pending_review', updated_at: new Date().toISOString() })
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
 * Solicita una Presigned PUT URL y sube la foto del vehículo directamente a Cloudflare R2.
 */
export async function uploadVehiclePhotoToR2(params: {
  vehicleId: string;
  file: File;
}): Promise<{ objectKey: string; publicUrl: string }> {
  const presignRes = await fetch('/api/storage/r2-presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: params.file.name,
      contentType: params.file.type || 'image/jpeg',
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
    headers: { 'Content-Type': params.file.type || 'image/jpeg' },
    body: params.file,
  });

  if (!putRes.ok) {
    throw new Error(`Error subiendo foto a Cloudflare R2 (HTTP ${putRes.status})`);
  }

  return {
    objectKey: presignData.objectKey,
    publicUrl: presignData.publicUrl ?? presignData.objectKey,
  };
}
