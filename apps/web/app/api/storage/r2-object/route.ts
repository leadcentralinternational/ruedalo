import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  createServerSupabaseClient,
  deleteR2Object,
  isR2Configured,
} from '@ruedalo/db';

export async function DELETE(request: Request) {
  if (!isR2Configured()) {
    return NextResponse.json(
      { ok: false, error: 'Cloudflare R2 no está configurado.' },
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
        { ok: false, error: 'Debes iniciar sesión para eliminar fotos.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as { objectKey?: string };
    const objectKey = (body.objectKey ?? '').trim().replace(/^\/+/, '');

    if (
      !objectKey.startsWith('vehicles/') ||
      objectKey.includes('..') ||
      objectKey.includes('\\')
    ) {
      return NextResponse.json(
        { ok: false, error: 'Clave de objeto inválida.' },
        { status: 400 }
      );
    }

    // Verificar propiedad: el prefijo pertenece al usuario autenticado o la foto pertenece a un vehículo del host
    const ownedByPrefix = objectKey.startsWith(`vehicles/${authData.user.id}/`);
    if (!ownedByPrefix) {
      const { data: photoRow } = await supabase
        .from('vehicle_photos')
        .select('id, vehicles!inner(host_id)')
        .eq('object_key', objectKey)
        .maybeSingle();

      const hostId = (
        photoRow as { vehicles?: { host_id?: string } } | null
      )?.vehicles?.host_id;

      if (hostId !== authData.user.id) {
        return NextResponse.json(
          { ok: false, error: 'No autorizado para eliminar esta imagen.' },
          { status: 403 }
        );
      }
    }

    await deleteR2Object(objectKey);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error eliminando imagen en R2' },
      { status: 500 }
    );
  }
}
