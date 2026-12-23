import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME
  );
}

function getR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('Faltan credenciales de Cloudflare R2 (R2_ACCOUNT_ID / KEYS).');
  }

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

function getBucketName(): string {
  return process.env.R2_BUCKET_NAME ?? 'ruedalo-preview';
}

export function resolveR2PublicUrl(objectKey: string): string {
  const cleanKey = objectKey.replace(/^\/+/, '');
  const rawBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.trim().replace(/\/$/, '') ?? '';
  if (
    rawBase &&
    (rawBase.startsWith('https://') || rawBase.startsWith('http://')) &&
    !rawBase.includes('example.com')
  ) {
    return `${rawBase}/${cleanKey}`;
  }
  return `/api/storage/r2-image/${cleanKey}`;
}

/**
 * Genera una Presigned PUT URL para subir fotos públicas de vehículos
 * directamente desde el navegador/app móvil hacia Cloudflare R2.
 */
export async function createR2PresignedPutUrl(params: {
  objectKey: string;
  contentType: string;
  expiresInSeconds?: number;
}) {
  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: params.objectKey,
    ContentType: params.contentType,
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? 120,
  });

  return {
    uploadUrl,
    objectKey: params.objectKey,
    publicUrl: resolveR2PublicUrl(params.objectKey),
  };
}

/**
 * Descarga un objeto almacenado en Cloudflare R2 para servirlo cacheado en Edge.
 */
export async function getR2Object(objectKey: string) {
  const client = getR2Client();
  const command = new GetObjectCommand({
    Bucket: getBucketName(),
    Key: objectKey,
  });
  return client.send(command);
}

/**
 * Sube un objeto directamente desde el servidor hacia Cloudflare R2
 * (ej. imagen de código QR configurada por un administrador).
 */
export async function putR2Object(params: {
  objectKey: string;
  body: Buffer | Uint8Array;
  contentType: string;
  cacheControl?: string;
}) {
  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: params.objectKey,
    Body: params.body,
    ContentType: params.contentType,
    CacheControl: params.cacheControl ?? 'public, max-age=31536000, immutable',
  });
  await client.send(command);
  return {
    objectKey: params.objectKey,
    publicUrl: resolveR2PublicUrl(params.objectKey),
  };
}

/**
 * Elimina un objeto de Cloudflare R2 (ej. al borrar una foto de vehículo).
 */
export async function deleteR2Object(objectKey: string) {
  const client = getR2Client();
  const command = new DeleteObjectCommand({
    Bucket: getBucketName(),
    Key: objectKey,
  });
  return client.send(command);
}
