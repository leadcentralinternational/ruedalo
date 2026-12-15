import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';
import { getDocTypeLabel } from '@ruedalo/types';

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
      .from('users')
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
      documentId?: string;
      dailyRateUsd?: number;
    };

    if (!body.itemId || !body.kind || !body.decision) {
      return NextResponse.json({ ok: false, error: 'Datos incompletos' }, { status: 400 });
    }

    const approved = body.decision === 'verificado';
    const now = new Date().toISOString();

    if (body.kind === 'identidad') {
      if (body.documentId) {
        const { data: updatedDoc } = await adminClient
          .from('kyc_documents')
          .update({
            status: approved ? 'approved' : 'rejected',
            reviewer_note: body.reviewerNote ?? null,
            reviewed_by: adminRow.id,
            reviewed_at: now,
          })
          .eq('id', body.documentId)
          .eq('user_id', body.itemId)
          .select('doc_type')
          .maybeSingle();

        const { data: allDocs } = await adminClient
          .from('kyc_documents')
          .select('doc_type, status, created_at')
          .eq('user_id', body.itemId)
          .order('created_at', { ascending: false });

        const latestByType = new Map<string, string>();
        for (const d of allDocs ?? []) {
          if (!latestByType.has(d.doc_type)) {
            latestByType.set(d.doc_type, d.status);
          }
        }
        const statuses = Array.from(latestByType.values());
        const hasRejected = statuses.includes('rejected');
        const requiredDocs = ['id_front', 'license_front', 'selfie_with_id'];
        const allApproved =
          requiredDocs.every((req) => latestByType.get(req) === 'approved') ||
          (statuses.length >= 3 && statuses.every((s) => s === 'approved'));

        const nextClientStatus = hasRejected
          ? 'rejected'
          : allApproved
            ? 'approved'
            : 'pending_review';

        await adminClient
          .from('clients')
          .update({
            kyc_status: nextClientStatus,
            kyc_rejection_reason: hasRejected
              ? body.reviewerNote ?? 'Uno o más documentos requieren corrección.'
              : null,
            updated_at: now,
          })
          .eq('id', body.itemId);

        if (!approved) {
          const docLabel = getDocTypeLabel(updatedDoc?.doc_type ?? 'documento');
          await adminClient.from('notifications').insert({
            user_id: body.itemId,
            type: 'kyc_rejected',
            title: `Actualización requerida: ${docLabel}`,
            body: body.reviewerNote ?? 'Por favor vuelve a subir este documento en Mi Perfil.',
            link_url: updatedDoc?.doc_type
              ? `/perfil?doc=${updatedDoc.doc_type}#doc-${updatedDoc.doc_type}`
              : '/perfil',
          });
        } else if (nextClientStatus === 'approved') {
          await adminClient.from('notifications').insert({
            user_id: body.itemId,
            type: 'kyc_approved',
            title: '¡Felicidades! Validación aprobada',
            body: '¡Felicidades! Todos tus documentos han sido aprobados. Ya puedes reservar o publicar vehículos.',
            link_url: '/perfil',
          });
        }

        return NextResponse.json({ ok: true, status: nextClientStatus });
      }

      await adminClient
        .from('clients')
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
      if (body.documentId) {
        const { data: updatedVehDoc } = await adminClient
          .from('vehicle_documents')
          .update({
            status: approved ? 'approved' : 'rejected',
            reviewer_note: body.reviewerNote ?? null,
            reviewed_by: adminRow.id,
            reviewed_at: now,
          })
          .eq('id', body.documentId)
          .eq('vehicle_id', body.itemId)
          .select('doc_type')
          .maybeSingle();

        const { data: allVehDocs } = await adminClient
          .from('vehicle_documents')
          .select('doc_type, status, created_at')
          .eq('vehicle_id', body.itemId)
          .order('created_at', { ascending: false });

        const latestVehByType = new Map<string, string>();
        for (const d of allVehDocs ?? []) {
          if (!latestVehByType.has(d.doc_type)) {
            latestVehByType.set(d.doc_type, d.status);
          }
        }
        const vehStatuses = Array.from(latestVehByType.values());
        const hasRejected = vehStatuses.includes('rejected');
        const allApproved = vehStatuses.length > 0 && vehStatuses.every((s) => s === 'approved');
        const isCounterOffer = typeof body.dailyRateUsd === 'number' && body.dailyRateUsd > 0;
        const nextVehStatus = hasRejected
          ? 'rejected'
          : allApproved
            ? isCounterOffer
              ? 'price_pending_host'
              : 'approved'
            : 'pending_review';

        const vehicleUpdatePayload: Record<string, unknown> = {
          status: nextVehStatus,
          kyv_rejection_reason: hasRejected
            ? body.reviewerNote ?? 'Uno o más recaudos requieren actualización.'
            : null,
          updated_at: now,
        };
        if (allApproved && isCounterOffer) {
          vehicleUpdatePayload.daily_rate_usd = body.dailyRateUsd;
        }

        const { data: vehicleRow } = await adminClient
          .from('vehicles')
          .update(vehicleUpdatePayload)
          .eq('id', body.itemId)
          .select('host_id, make, model, daily_rate_usd')
          .single();

        if (vehicleRow?.host_id && (!approved || nextVehStatus === 'price_pending_host' || nextVehStatus === 'approved')) {
          const vehDocLabel = getDocTypeLabel(updatedVehDoc?.doc_type ?? 'documento');
          const assignedRate = Number(vehicleRow.daily_rate_usd ?? body.dailyRateUsd ?? 0);
          await adminClient.from('notifications').insert({
            user_id: vehicleRow.host_id,
            type: nextVehStatus === 'rejected' ? 'kyv_rejected' : 'kyv_approved',
            title:
              nextVehStatus === 'approved'
                ? `Vehículo aprobado y publicado: ${vehicleRow.make} ${vehicleRow.model}`
                : nextVehStatus === 'price_pending_host'
                  ? `Contraoferta de tarifa: ${vehicleRow.make} ${vehicleRow.model} ($${assignedRate}/24h)`
                  : `Actualización requerida (${vehDocLabel}) · ${vehicleRow.make} ${vehicleRow.model}`,
            body:
              nextVehStatus === 'approved'
                ? `Tu vehículo fue aprobado con la tarifa propuesta de $${assignedRate}/24h y ya está publicado.`
                : nextVehStatus === 'price_pending_host'
                  ? `Administración propuso una tarifa de $${assignedRate}/24h. Ingresa a Mis publicaciones para aceptar o contraofertar.`
                  : body.reviewerNote ?? 'Revisa los documentos de tu vehículo.',
            link_url: '/perfil?tab=publicaciones',
          });
        }

        return NextResponse.json({ ok: true, status: nextVehStatus });
      }

      const isCounterOffer = approved && typeof body.dailyRateUsd === 'number' && body.dailyRateUsd > 0;
      const nextGlobalVehStatus = !approved
        ? 'rejected'
        : isCounterOffer
          ? 'price_pending_host'
          : 'approved';
      const globalUpdatePayload: Record<string, unknown> = {
        status: nextGlobalVehStatus,
        kyv_rejection_reason: approved ? null : body.reviewerNote ?? 'Documentación rechazada.',
        updated_at: now,
      };
      if (isCounterOffer) {
        globalUpdatePayload.daily_rate_usd = body.dailyRateUsd;
      }

      const { data: vehicleRow } = await adminClient
        .from('vehicles')
        .update(globalUpdatePayload)
        .eq('id', body.itemId)
        .select('host_id, make, model, daily_rate_usd')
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
        const assignedRate = Number(vehicleRow.daily_rate_usd ?? body.dailyRateUsd ?? 0);
        await adminClient.from('notifications').insert({
          user_id: vehicleRow.host_id,
          type: approved ? 'kyv_approved' : 'kyv_rejected',
          title:
            nextGlobalVehStatus === 'approved'
              ? `Vehículo aprobado y publicado: ${vehicleRow.make} ${vehicleRow.model}`
              : nextGlobalVehStatus === 'price_pending_host'
                ? `Contraoferta de tarifa: ${vehicleRow.make} ${vehicleRow.model} ($${assignedRate}/24h)`
                : `Publicación rechazada: ${vehicleRow.make} ${vehicleRow.model}`,
          body:
            nextGlobalVehStatus === 'approved'
              ? `Tu vehículo fue aprobado con la tarifa propuesta de $${assignedRate}/24h y ya está publicado.`
              : nextGlobalVehStatus === 'price_pending_host'
                ? `Administración propuso una tarifa de $${assignedRate}/24h. Ingresa a Mis publicaciones para aceptar o contraofertar.`
                : body.reviewerNote ?? 'Revisa los documentos de tu vehículo.',
          link_url: '/perfil?tab=publicaciones',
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
