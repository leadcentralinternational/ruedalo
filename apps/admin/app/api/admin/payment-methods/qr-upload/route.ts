import { NextResponse } from 'next/server';
import { isR2Configured, putR2Object } from '@ruedalo/db';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

const ALLOWED_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: Request) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    if (!isR2Configured()) {
      return NextResponse.json(
        { ok: false, error: 'Cloudflare R2 no está configurado en el servidor.' },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: 'Adjunta una imagen válida del código QR.' },
        { status: 400 }
      );
    }

    const ext = ALLOWED_MIME[file.type];
    if (!ext) {
      return NextResponse.json(
        { ok: false, error: 'Formato no permitido. Usa PNG, JPG o WebP.' },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'La imagen del QR debe pesar menos de 5 MB.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const objectKey = `payment-methods/binance-qr-${Date.now()}.${ext}`;

    await putR2Object({
      objectKey,
      body: Buffer.from(arrayBuffer),
      contentType: file.type,
    });

    // Usamos la ruta proxy interna /api/storage/r2-image/... disponible tanto en apps/admin como en apps/web
    const proxyUrl = `/api/storage/r2-image/${objectKey}`;

    return NextResponse.json({
      ok: true,
      objectKey,
      publicUrl: proxyUrl,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error subiendo imagen QR.' },
      { status: 500 }
    );
  }
}
