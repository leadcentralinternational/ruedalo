import { NextResponse } from 'next/server';
import { createR2PresignedPutUrl, isR2Configured } from '@ruedalo/db';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function POST(request: Request) {
  if (!isR2Configured()) {
    return NextResponse.json(
      { ok: false, error: 'Cloudflare R2 no está configurado en este entorno.' },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as {
      fileName?: string;
      contentType?: string;
      vehicleId?: string;
    };

    const contentType = body.contentType ?? 'image/jpeg';
    if (!ALLOWED_TYPES.has(contentType)) {
      return NextResponse.json(
        { ok: false, error: 'Formato no permitido. Usa JPEG, PNG o WebP.' },
        { status: 400 }
      );
    }

    const safeName = (body.fileName ?? 'vehicle-photo.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
    const folder = (body.vehicleId ?? 'demo').replace(/[^a-zA-Z0-9_-]/g, '');
    const objectKey = `vehicles/${folder}/${Date.now()}-${safeName}`;

    const presigned = await createR2PresignedPutUrl({
      objectKey,
      contentType,
      expiresInSeconds: 120,
    });

    return NextResponse.json({
      ok: true,
      ...presigned,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error generando URL firmada' },
      { status: 500 }
    );
  }
}
