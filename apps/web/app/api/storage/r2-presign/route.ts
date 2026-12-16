import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  createR2PresignedPutUrl,
  createServerSupabaseClient,
  isR2Configured,
} from '@ruedalo/db';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function POST(request: Request) {
  if (!isR2Configured()) {
    return NextResponse.json(
      { ok: false, error: 'Cloudflare R2 no está configurado en este entorno.' },
      { status: 503 }
    );
  }

  try {
    const cookieStore = await cookies();
    const supabase = createServerSupabaseClient({
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          try {
            cookieStore.set(name, value, options);
          } catch {
            // Ignored when headers already sent
          }
        });
      },
    });

    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      return NextResponse.json(
        { ok: false, error: 'Debes iniciar sesión para subir fotos.' },
        { status: 401 }
      );
    }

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
    const folder = (body.vehicleId ?? 'upload').replace(/[^a-zA-Z0-9_-]/g, '');
    const objectKey = `vehicles/${authData.user.id}/${folder}/${Date.now()}-${safeName}`;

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
