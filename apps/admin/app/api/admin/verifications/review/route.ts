import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const userClient = createServerSupabaseClient({
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          try {
            cookieStore.set(name, value, options);
          } catch {
            // Ignored
          }
        });
      },
    });

    const { data: authData } = await userClient.auth.getUser();
    if (!authData.user) {
      return NextResponse.json({ ok: false, error: 'No autenticado' }, { status: 401 });
    }

    const adminClient = createAdminServiceClient();
    const { data: adminRow } = await adminClient
      .from('admin_users')
      .select('id, is_active')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (!adminRow || !adminRow.is_active) {
      return NextResponse.json({ ok: false, error: 'Acceso denegado' }, { status: 403 });
    }

    const body = (await request.json()) as {
      itemId?: string;
      kind?: 'identidad' | 'vehiculo';
      decision?: 'verificado' | 'rechazado';
      reviewerNote?: string;
    };

    if (!body.itemId || !body.kind || !body.decision) {
      return NextResponse.json({ ok: false, error: 'Datos incompletos' }, { status: 400 });
    }

    const approved = body.decision === 'verificado';
    const now = new Date().toISOString();

    if (body.kind === 'identidad') {
      await adminClient
        .from('profiles')
        .update({
          kyc_status: approved ? 'approved' : 'rejected',
          kyc_rejection_reason: approved ? null : body.reviewerNote ?? 'Documentación rechazada.',
          updated_at: now,
        })
        .eq('id', body.itemId);

      await adminClient
        .from('kyc_documents')
        .update({
          status: approved ? 'approved' : 'rejected',
          reviewed_by: adminRow.id,
          reviewed_at: now,
        })
        .eq('user_id', body.itemId);

      await adminClient.from('notifications').insert({
        user_id: body.itemId,
        type: approved ? 'kyc_approved' : 'kyc_rejected',
        title: approved
          ? '¡Felicidades! Validación aprobada'
          : 'Tu validación de identidad requiere ajustes',
        body: approved
          ? '¡Felicidades! Tu validación ha sido creada y aprobada con éxito. Ya puedes reservar o publicar vehículos.'
          : body.reviewerNote ?? 'Revisa tus documentos en Mi Perfil.',
        link_url: '/perfil',
      });
    } else {
      const { data: vehicleRow } = await adminClient
        .from('vehicles')
        .update({
          status: approved ? 'approved' : 'rejected',
          kyv_rejection_reason: approved ? null : body.reviewerNote ?? 'Documentación rechazada.',
          updated_at: now,
        })
        .eq('id', body.itemId)
        .select('host_id, make, model')
        .single();

      await adminClient
        .from('vehicle_documents')
        .update({
          status: approved ? 'approved' : 'rejected',
          reviewed_by: adminRow.id,
          reviewed_at: now,
        })
        .eq('vehicle_id', body.itemId);

      if (vehicleRow?.host_id) {
        await adminClient.from('notifications').insert({
          user_id: vehicleRow.host_id,
          type: approved ? 'kyv_approved' : 'kyv_rejected',
          title: approved
            ? `Vehículo aprobado: ${vehicleRow.make} ${vehicleRow.model}`
            : `Publicación rechazada: ${vehicleRow.make} ${vehicleRow.model}`,
          body: approved
            ? '¡Felicidades! Tu vehículo ya está publicado y visible en el catálogo de RUEDALO.'
            : body.reviewerNote ?? 'Revisa los documentos de tu vehículo.',
          link_url: '/perfil',
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
