import { NextResponse } from 'next/server';
import { getDocTypeLabel } from '@ruedalo/types';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export async function POST(request: Request) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;
    const { adminClient, adminRow } = auth.ctx;

    const body = (await request.json()) as {
      itemId?: string;
      kind?: 'identidad' | 'conduccion' | 'vehiculo';
      decision?: 'verificado' | 'rechazado';
      reviewerNote?: string;
      documentId?: string;
      dailyRateUsd?: number;
      counterOfferOnly?: boolean;
    };

    if (
      !body.itemId ||
      (body.kind !== 'identidad' && body.kind !== 'conduccion' && body.kind !== 'vehiculo') ||
      (body.decision !== 'verificado' && body.decision !== 'rechazado')
    ) {
      return NextResponse.json({ ok: false, error: 'Datos o parámetros inválidos' }, { status: 400 });
    }

    if (
      body.dailyRateUsd !== undefined &&
      (!Number.isFinite(body.dailyRateUsd) || body.dailyRateUsd < 10 || body.dailyRateUsd > 1000)
    ) {
      return NextResponse.json(
        { ok: false, error: 'La tarifa diaria debe estar entre $10 y $1000 USD.' },
        { status: 400 }
      );
    }

    const approved = body.decision === 'verificado';
    const now = new Date().toISOString();

    if (body.kind === 'identidad' || body.kind === 'conduccion') {
      const clientId = body.itemId.replace(/^driving:/, '');
      const isLevel1 = body.kind === 'identidad';
      const stageDocTypes = isLevel1
        ? ['id_front', 'id_back', 'selfie_with_id']
        : ['license_front', 'license_back', 'medical_cert'];
      const requiredDocs = isLevel1
        ? ['id_front', 'selfie_with_id']
        : ['license_front', 'license_back', 'medical_cert'];

      const computeAggregateStatus = (l1: string, l2: string) => {
        if (l1 === 'rejected' || l2 === 'rejected') return 'rejected';
        if (l1 === 'approved' && l2 === 'approved') return 'approved';
        if (
          l1 === 'pending_review' ||
          l1 === 'approved' ||
          l2 === 'pending_review' ||
          l2 === 'approved'
        ) {
          return 'pending_review';
        }
        return 'not_submitted';
      };

      const { data: currClient } = await adminClient
        .from('clients')
        .select('identity_status, identity_rejection_reason, driving_status, driving_rejection_reason')
        .eq('id', clientId)
        .maybeSingle();

      if (body.documentId) {
        const { data: updatedDoc, error: docErr } = await adminClient
          .from('kyc_documents')
          .update({
            status: approved ? 'approved' : 'rejected',
            reviewer_note: body.reviewerNote ?? null,
            reviewed_by: adminRow.id,
            reviewed_at: now,
          })
          .eq('id', body.documentId)
          .eq('user_id', clientId)
          .select('doc_type')
          .maybeSingle();

        if (docErr) {
          return NextResponse.json({ ok: false, error: docErr.message }, { status: 500 });
        }

        const { data: allDocs } = await adminClient
          .from('kyc_documents')
          .select('doc_type, status, created_at')
          .eq('user_id', clientId)
          .in('doc_type', stageDocTypes)
          .order('created_at', { ascending: false });

        const latestByType = new Map<string, string>();
        for (const d of allDocs ?? []) {
          if (!latestByType.has(d.doc_type)) {
            latestByType.set(d.doc_type, d.status);
          }
        }
        const statuses = Array.from(latestByType.values());
        const hasRejected = statuses.includes('rejected');
        const allApproved = requiredDocs.every((req) => latestByType.get(req) === 'approved');

        const nextStageStatus = hasRejected
          ? 'rejected'
          : allApproved
            ? 'approved'
            : 'pending_review';

        const nextL1 = isLevel1 ? nextStageStatus : (currClient?.identity_status ?? 'not_submitted');
        const nextL2 = isLevel1 ? (currClient?.driving_status ?? 'not_submitted') : nextStageStatus;
        const nextAgg = computeAggregateStatus(nextL1, nextL2);

        const clientUpdate: Record<string, unknown> = {
          kyc_status: nextAgg,
          updated_at: now,
        };
        if (isLevel1) {
          clientUpdate.identity_status = nextStageStatus;
          clientUpdate.identity_rejection_reason = hasRejected
            ? body.reviewerNote ?? 'Uno o más recaudos de Identidad requieren corrección.'
            : null;
        } else {
          clientUpdate.driving_status = nextStageStatus;
          clientUpdate.driving_rejection_reason = hasRejected
            ? body.reviewerNote ?? 'Uno o más recaudos de Conducción requieren corrección.'
            : null;
        }
        clientUpdate.kyc_rejection_reason =
          nextL1 === 'rejected'
            ? (clientUpdate.identity_rejection_reason ?? currClient?.identity_rejection_reason ?? null)
            : nextL2 === 'rejected'
              ? (clientUpdate.driving_rejection_reason ?? currClient?.driving_rejection_reason ?? null)
              : null;

        const { error: clientErr } = await adminClient
          .from('clients')
          .update(clientUpdate)
          .eq('id', clientId);

        if (clientErr) {
          return NextResponse.json({ ok: false, error: clientErr.message }, { status: 500 });
        }

        if (!approved) {
          const docLabel = getDocTypeLabel(updatedDoc?.doc_type ?? 'documento');
          await adminClient.from('notifications').insert({
            user_id: clientId,
            type: 'kyc_rejected',
            title: `Actualización requerida (${isLevel1 ? 'Nivel 1' : 'Nivel 2'}): ${docLabel}`,
            body: body.reviewerNote ?? 'Por favor vuelve a subir este documento en Mi Perfil.',
            link_url: updatedDoc?.doc_type
              ? `/perfil?doc=${updatedDoc.doc_type}#doc-${updatedDoc.doc_type}`
              : isLevel1
                ? '/perfil#nivel-1'
                : '/perfil#nivel-2',
          });
        } else if (nextStageStatus === 'approved') {
          await adminClient.from('notifications').insert({
            user_id: clientId,
            type: 'kyc_approved',
            title: isLevel1
              ? '¡Nivel 1 (Identidad) aprobado!'
              : '¡Nivel 2 (Conducción) aprobado!',
            body: isLevel1
              ? 'Tu identidad fue verificada. Ya puedes publicar tus vehículos en RUEDALO. Completa Nivel 2 cuando desees alquilar.'
              : 'Tu licencia y certificado médico fueron aprobados. Ya estás habilitado para alquilar vehículos en RUEDALO.',
            link_url: isLevel1 ? '/publicar' : '/explorar',
          });
        }

        return NextResponse.json({ ok: true, status: nextStageStatus });
      }

      // Revisión global de la etapa seleccionada: actualiza solo la última versión de cada doc_type de esa etapa
      const { data: latestDocs } = await adminClient
        .from('kyc_documents')
        .select('id, doc_type, created_at')
        .eq('user_id', clientId)
        .in('doc_type', stageDocTypes)
        .order('created_at', { ascending: false });

      const latestIds: string[] = [];
      const seenTypes = new Set<string>();
      for (const d of latestDocs ?? []) {
        if (!seenTypes.has(d.doc_type)) {
          seenTypes.add(d.doc_type);
          latestIds.push(d.id);
        }
      }

      if (latestIds.length > 0) {
        await adminClient
          .from('kyc_documents')
          .update({
            status: approved ? 'approved' : 'rejected',
            reviewer_note: body.reviewerNote ?? null,
            reviewed_by: adminRow.id,
            reviewed_at: now,
          })
          .in('id', latestIds);
      }

      const nextStageStatus = approved ? 'approved' : 'rejected';
      const nextL1 = isLevel1 ? nextStageStatus : (currClient?.identity_status ?? 'not_submitted');
      const nextL2 = isLevel1 ? (currClient?.driving_status ?? 'not_submitted') : nextStageStatus;
      const nextAgg = computeAggregateStatus(nextL1, nextL2);

      const clientUpdate: Record<string, unknown> = {
        kyc_status: nextAgg,
        updated_at: now,
      };
      if (isLevel1) {
        clientUpdate.identity_status = nextStageStatus;
        clientUpdate.identity_rejection_reason = approved
          ? null
          : body.reviewerNote ?? 'Documentación de Identidad rechazada.';
      } else {
        clientUpdate.driving_status = nextStageStatus;
        clientUpdate.driving_rejection_reason = approved
          ? null
          : body.reviewerNote ?? 'Documentación de Conducción rechazada.';
      }
      clientUpdate.kyc_rejection_reason =
        nextL1 === 'rejected'
          ? (clientUpdate.identity_rejection_reason ?? currClient?.identity_rejection_reason ?? null)
          : nextL2 === 'rejected'
            ? (clientUpdate.driving_rejection_reason ?? currClient?.driving_rejection_reason ?? null)
            : null;

      const { error: clientErr } = await adminClient
        .from('clients')
        .update(clientUpdate)
        .eq('id', clientId);

      if (clientErr) {
        return NextResponse.json({ ok: false, error: clientErr.message }, { status: 500 });
      }

      await adminClient.from('notifications').insert({
        user_id: clientId,
        type: approved ? 'kyc_approved' : 'kyc_rejected',
        title: approved
          ? isLevel1
            ? '¡Nivel 1 (Identidad) aprobado!'
            : '¡Nivel 2 (Conducción) aprobado!'
          : isLevel1
            ? 'Tu Validación de Identidad (Nivel 1) requiere ajustes'
            : 'Tu Validación de Conducción (Nivel 2) requiere ajustes',
        body: approved
          ? isLevel1
            ? 'Tu identidad fue verificada. Ya puedes publicar tus vehículos en RUEDALO. Completa Nivel 2 cuando desees alquilar.'
            : 'Tu licencia y certificado médico fueron aprobados. Ya puedes alquilar vehículos en RUEDALO.'
          : body.reviewerNote ?? 'Revisa tus documentos en Mi Perfil.',
        link_url: approved
          ? isLevel1
            ? '/publicar'
            : '/explorar'
          : isLevel1
            ? '/perfil#nivel-1'
            : '/perfil#nivel-2',
      });

      return NextResponse.json({ ok: true, status: nextStageStatus });
    }

    // kind === 'vehiculo'
    if (body.counterOfferOnly && typeof body.dailyRateUsd === 'number' && body.dailyRateUsd > 0) {
      const { data: vehicleRow, error: vehErr } = await adminClient
        .from('vehicles')
        .update({
          daily_rate_usd: Math.round(body.dailyRateUsd),
          status: 'price_pending_host',
          updated_at: now,
        })
        .eq('id', body.itemId)
        .select('host_id, make, model, daily_rate_usd')
        .single();

      if (vehErr) {
        return NextResponse.json({ ok: false, error: vehErr.message }, { status: 500 });
      }

      if (vehicleRow?.host_id) {
        await adminClient.from('notifications').insert({
          user_id: vehicleRow.host_id,
          type: 'kyv_approved',
          title: `Contraoferta de tarifa: ${vehicleRow.make} ${vehicleRow.model} ($${vehicleRow.daily_rate_usd}/24h)`,
          body: `Administración propuso una tarifa de $${vehicleRow.daily_rate_usd}/24h. Ingresa a Validación de carros para aceptar o contraofertar.`,
          link_url: '/perfil?tab=carros',
        });
      }

      return NextResponse.json({ ok: true, status: 'price_pending_host' });
    }

    if (body.documentId) {
      const { data: updatedVehDoc, error: vDocErr } = await adminClient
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

      if (vDocErr) {
        return NextResponse.json({ ok: false, error: vDocErr.message }, { status: 500 });
      }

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
        vehicleUpdatePayload.daily_rate_usd = Math.round(body.dailyRateUsd!);
      }

      const { data: vehicleRow, error: vehErr } = await adminClient
        .from('vehicles')
        .update(vehicleUpdatePayload)
        .eq('id', body.itemId)
        .select('host_id, make, model, daily_rate_usd')
        .single();

      if (vehErr) {
        return NextResponse.json({ ok: false, error: vehErr.message }, { status: 500 });
      }

      if (
        vehicleRow?.host_id &&
        (!approved || nextVehStatus === 'price_pending_host' || nextVehStatus === 'approved')
      ) {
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
                ? `Administración propuso una tarifa de $${assignedRate}/24h. Ingresa a Validación de carros para aceptar o contraofertar.`
                : body.reviewerNote ?? 'Revisa los documentos de tu vehículo.',
          link_url: '/perfil?tab=carros',
        });
      }

      return NextResponse.json({ ok: true, status: nextVehStatus });
    }

    // Revisión global KYV: actualiza solo la última versión de cada doc_type
    const { data: latestVehDocs } = await adminClient
      .from('vehicle_documents')
      .select('id, doc_type, created_at')
      .eq('vehicle_id', body.itemId)
      .order('created_at', { ascending: false });

    const latestVehIds: string[] = [];
    const seenVehTypes = new Set<string>();
    for (const d of latestVehDocs ?? []) {
      if (!seenVehTypes.has(d.doc_type)) {
        seenVehTypes.add(d.doc_type);
        latestVehIds.push(d.id);
      }
    }

    if (latestVehIds.length > 0) {
      await adminClient
        .from('vehicle_documents')
        .update({
          status: approved ? 'approved' : 'rejected',
          reviewer_note: body.reviewerNote ?? null,
          reviewed_by: adminRow.id,
          reviewed_at: now,
        })
        .in('id', latestVehIds);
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
      globalUpdatePayload.daily_rate_usd = Math.round(body.dailyRateUsd!);
    }

    const { data: vehicleRow, error: vehErr } = await adminClient
      .from('vehicles')
      .update(globalUpdatePayload)
      .eq('id', body.itemId)
      .select('host_id, make, model, daily_rate_usd')
      .single();

    if (vehErr) {
      return NextResponse.json({ ok: false, error: vehErr.message }, { status: 500 });
    }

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
              ? `Administración propuso una tarifa de $${assignedRate}/24h. Ingresa a Validación de carros para aceptar o contraofertar.`
              : body.reviewerNote ?? 'Revisa los documentos de tu vehículo.',
        link_url: '/perfil?tab=carros',
      });
    }

    return NextResponse.json({ ok: true, status: nextGlobalVehStatus });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
