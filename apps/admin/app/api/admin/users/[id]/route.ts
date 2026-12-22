import { NextResponse } from 'next/server';
import { getDocTypeLabel } from '@ruedalo/types';
import { requireActiveAdmin } from '@/lib/server-admin-auth';
import { resolveVehiclePhotoUrl } from '@/lib/rental-logic';

export const dynamic = 'force-dynamic';

function parseTripRange(rangeVal: unknown, fallbackDate: string): { start: string; end: string } {
  const match = String(rangeVal ?? '').match(/^[\[(]([^,]+),([^)\]]+)[\])]$/);
  if (!match) return { start: fallbackDate, end: fallbackDate };
  const start = match[1].replace(/"/g, '').trim().slice(0, 10) || fallbackDate;
  const end = match[2].replace(/"/g, '').trim().slice(0, 10) || fallbackDate;
  return { start, end };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;
    const { adminClient } = auth.ctx;

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ ok: false, error: 'Falta id de usuario' }, { status: 400 });
    }

    const [
      clientRes,
      authUserRes,
      kycDocsRes,
      vehiclesRes,
      bookingsRes,
      payoutsRes,
      payerPaymentsRes,
    ] = await Promise.all([
      adminClient.from('clients').select('*').eq('id', id).maybeSingle(),
      adminClient.auth.admin.getUserById(id),
      adminClient
        .from('kyc_documents')
        .select('*')
        .eq('user_id', id)
        .order('created_at', { ascending: false }),
      adminClient
        .from('vehicles')
        .select('*')
        .eq('host_id', id)
        .order('created_at', { ascending: false }),
      adminClient
        .from('bookings')
        .select('*')
        .or(`guest_id.eq.${id},host_id.eq.${id}`)
        .order('created_at', { ascending: false }),
      adminClient
        .from('payouts')
        .select('*')
        .eq('recipient_id', id)
        .order('created_at', { ascending: false }),
      adminClient
        .from('payments')
        .select('*')
        .eq('payer_id', id)
        .order('created_at', { ascending: false }),
    ]);

    if (clientRes.error || !clientRes.data) {
      return NextResponse.json(
        { ok: false, error: clientRes.error?.message ?? 'Usuario no encontrado' },
        { status: 404 }
      );
    }

    const client = clientRes.data;
    const authUser = authUserRes.data?.user ?? null;
    const rawVehicles = vehiclesRes.data ?? [];
    const rawBookings = bookingsRes.data ?? [];
    const rawPayouts = payoutsRes.data ?? [];
    const rawPayerPayments = payerPaymentsRes.data ?? [];

    // Collect related vehicle IDs & counterpart client IDs for bookings
    const allVehicleIds = Array.from(
      new Set([
        ...rawVehicles.map((v) => v.id),
        ...rawBookings.map((b) => b.vehicle_id),
      ])
    );
    const counterpartIds = Array.from(
      new Set(
        rawBookings
          .map((b) => (b.host_id === id ? b.guest_id : b.host_id))
          .filter((cid) => cid && cid !== id)
      )
    );
    const bookingIds = rawBookings.map((b) => b.id);

    const [photosRes, relatedVehiclesRes, counterpartsRes, bookingPaymentsRes] =
      await Promise.all([
        rawVehicles.length > 0
          ? adminClient
              .from('vehicle_photos')
              .select('id, vehicle_id, object_key, public_url, is_cover, sort_order')
              .in(
                'vehicle_id',
                rawVehicles.map((v) => v.id)
              )
              .order('sort_order', { ascending: true })
          : Promise.resolve({ data: [] }),
        allVehicleIds.length > 0
          ? adminClient
              .from('vehicles')
              .select('id, make, model, year, plate')
              .in('id', allVehicleIds)
          : Promise.resolve({ data: [] }),
        counterpartIds.length > 0
          ? adminClient
              .from('clients')
              .select('id, first_name, last_name, full_name, phone_whatsapp')
              .in('id', counterpartIds)
          : Promise.resolve({ data: [] }),
        bookingIds.length > 0
          ? adminClient
              .from('payments')
              .select('*')
              .in('booking_id', bookingIds)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] }),
      ]);

    const vehiclePhotos = photosRes.data ?? [];
    const relatedVehicleMap = new Map(
      (relatedVehiclesRes.data ?? []).map((v) => [v.id, v])
    );
    const counterpartMap = new Map(
      (counterpartsRes.data ?? []).map((c) => [c.id, c])
    );
    const bookingMap = new Map(rawBookings.map((b) => [b.id, b]));

    // Deduplicate latest KYC doc per doc_type
    const rawKycDocs = kycDocsRes.data ?? [];
    const latestKycMap = new Map<string, (typeof rawKycDocs)[number]>();
    for (const d of rawKycDocs) {
      if (!latestKycMap.has(d.doc_type)) {
        latestKycMap.set(d.doc_type, d);
      }
    }

    const kycDocuments = Array.from(latestKycMap.values()).map((d) => ({
      id: d.id,
      docType: d.doc_type,
      stage: ['id_front', 'id_back', 'selfie_with_id'].includes(d.doc_type)
        ? ('nivel_1' as const)
        : ('nivel_2' as const),
      label: getDocTypeLabel(d.doc_type),
      status: d.status,
      expiresAt: (d as { expires_at?: string | null }).expires_at ?? null,
      reviewerNote: (d as { reviewer_note?: string | null }).reviewer_note ?? null,
      metadata: (d as { metadata_json?: Record<string, unknown> | null }).metadata_json ?? null,
      storagePath: d.storage_path,
      fileName: d.storage_path.split('/').pop() ?? d.storage_path,
      createdAt: d.created_at,
      reviewedAt: d.reviewed_at ?? null,
    }));

    const vehicles = rawVehicles.map((v) => {
      const photos = vehiclePhotos
        .filter((ph) => ph.vehicle_id === v.id)
        .slice()
        .sort((a, b) =>
          a.is_cover === b.is_cover
            ? Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0)
            : a.is_cover
              ? -1
              : 1
        );
      const coverUrl = photos[0]
        ? resolveVehiclePhotoUrl(photos[0].public_url, photos[0].object_key) ?? ''
        : '';
      return {
        id: v.id,
        title: `${v.make} ${v.model}`,
        year: v.year,
        plate: v.plate,
        city: v.city,
        dailyRateUsd: Number(v.daily_rate_usd ?? 0),
        status: v.status,
        kyvRejectionReason: v.kyv_rejection_reason ?? null,
        coverUrl,
        photosCount: photos.length,
        createdAt: v.created_at,
      };
    });

    const trips = rawBookings.map((b) => {
      const veh = relatedVehicleMap.get(b.vehicle_id);
      const isHost = b.host_id === id;
      const cp = counterpartMap.get(isHost ? b.guest_id : b.host_id);
      const cpName =
        [cp?.first_name, cp?.last_name].filter(Boolean).join(' ').trim() ||
        cp?.full_name ||
        (isHost ? 'Conductor' : 'Anfitrión');
      const range = parseTripRange(b.trip_range, String(b.created_at ?? '').slice(0, 10));
      const depositUsd = Number(b.security_deposit_usd ?? 0);
      const totalPayableUsd = Number(b.total_payable_usd ?? 0);
      return {
        id: b.id,
        bookingCode: b.booking_code,
        roleInTrip: isHost ? ('anfitrion' as const) : ('conductor' as const),
        vehicleTitle: veh ? `${veh.make} ${veh.model} (${veh.year})` : 'Vehículo',
        vehiclePlate: veh?.plate ?? '—',
        counterpartName: cpName,
        startDate: range.start,
        endDate: range.end,
        daysCount: b.days_count,
        status: b.status,
        tripTotalUsd: Math.max(0, totalPayableUsd - depositUsd),
        securityDepositUsd: depositUsd,
        totalPayableUsd,
        hostNetPayoutUsd: Number(b.host_net_payout_usd ?? 0),
        createdAt: b.created_at,
      };
    });

    const payouts = rawPayouts.map((po) => {
      const bk = bookingMap.get(po.booking_id);
      return {
        id: po.id,
        bookingId: po.booking_id,
        bookingCode: bk?.booking_code ?? po.booking_id.slice(0, 8),
        payoutType: po.payout_type,
        status: po.status,
        method: po.method,
        amountUsd: Number(po.amount_usd ?? 0),
        referenceCode: po.reference_code ?? null,
        createdAt: po.created_at,
        processedAt: po.processed_at ?? null,
      };
    });

    // Combine payments made by user (conductor) or tied to user's bookings
    const paymentById = new Map<string, (typeof rawPayerPayments)[number]>();
    for (const p of [...rawPayerPayments, ...(bookingPaymentsRes.data ?? [])]) {
      if (p.payer_id === id) {
        paymentById.set(p.id, p);
      }
    }
    const paymentsMade = Array.from(paymentById.values())
      .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
      .map((p) => {
        const bk = bookingMap.get(p.booking_id);
        return {
          id: p.id,
          bookingId: p.booking_id,
          bookingCode: bk?.booking_code ?? p.booking_id.slice(0, 8),
          method: p.method,
          amountUsd: Number(p.amount_usd ?? 0),
          referenceCode: p.reference_code ?? null,
          paidAtDate: p.paid_at_date ?? null,
          receiptStoragePath: p.receipt_storage_path ?? null,
          status: p.status,
          createdAt: p.created_at,
        };
      });

    const payoutsReceivedUsd = payouts
      .filter((p) => p.status === 'completed')
      .reduce((sum, p) => sum + p.amountUsd, 0);
    const payoutsPendingUsd = payouts
      .filter((p) => p.status === 'pending' || p.status === 'processing')
      .reduce((sum, p) => sum + p.amountUsd, 0);
    const paymentsVerifiedUsd = paymentsMade
      .filter((p) => p.status === 'verified')
      .reduce((sum, p) => sum + p.amountUsd, 0);
    const paymentsUnderReviewUsd = paymentsMade
      .filter((p) => p.status === 'under_review' || p.status === 'pending')
      .reduce((sum, p) => sum + p.amountUsd, 0);

    const completedTripsCount = trips.filter(
      (t) => t.status === 'completed' || t.status === 'closed'
    ).length;

    const fullName =
      [client.first_name, client.last_name].filter(Boolean).join(' ').trim() ||
      client.full_name ||
      'Sin nombre';

    return NextResponse.json({
      ok: true,
      detail: {
        profile: {
          id: client.id,
          firstName: client.first_name ?? '',
          lastName: client.last_name ?? '',
          fullName,
          email: authUser?.email ?? '',
          emailConfirmedAt: authUser?.email_confirmed_at ?? null,
          lastSignInAt: authUser?.last_sign_in_at ?? null,
          authProvider:
            (authUser?.app_metadata?.provider as string | undefined) ?? 'email',
          phone: client.phone_whatsapp ?? '',
          city: client.city ?? 'Venezuela',
          birthDate: client.birth_date ?? null,
          role: client.user_mode ?? 'ambos',
          nationalIdType: client.national_id_type ?? null,
          nationalIdNumber: client.national_id_number ?? null,
          nationalIdExpiresAt: client.national_id_expires_at ?? null,
          driverLicenseNumber: client.driver_license_number ?? null,
          driverLicenseGrade: client.driver_license_grade ?? null,
          driverLicenseExpiresAt: client.driver_license_expires_at ?? null,
          medicalCertNumber: client.medical_cert_number ?? null,
          medicalCertExpiresAt: client.medical_cert_expires_at ?? null,
          identityStatus: client.identity_status ?? 'not_submitted',
          identityRejectionReason: client.identity_rejection_reason ?? null,
          drivingStatus: client.driving_status ?? 'not_submitted',
          drivingRejectionReason: client.driving_rejection_reason ?? null,
          kycStatus: client.kyc_status ?? 'not_submitted',
          kycRejectionReason: client.kyc_rejection_reason ?? null,
          isSuspended: Boolean(client.is_suspended),
          outstandingDebtUsd: Number(client.outstanding_debt_usd ?? 0),
          payoutMethod: client.payout_method_json ?? null,
          createdAt: client.created_at,
          updatedAt: client.updated_at,
        },
        summary: {
          totalTrips: trips.length,
          completedTrips: completedTripsCount,
          tripsAsHost: trips.filter((t) => t.roleInTrip === 'anfitrion').length,
          tripsAsGuest: trips.filter((t) => t.roleInTrip === 'conductor').length,
          vehiclesTotal: vehicles.length,
          vehiclesActive: vehicles.filter((v) => v.status === 'approved').length,
          payoutsReceivedUsd,
          payoutsReceivedCount: payouts.filter((p) => p.status === 'completed').length,
          payoutsPendingUsd,
          payoutsPendingCount: payouts.filter(
            (p) => p.status === 'pending' || p.status === 'processing'
          ).length,
          paymentsVerifiedUsd,
          paymentsUnderReviewUsd,
          paymentsMadeCount: paymentsMade.length,
        },
        kycDocuments,
        vehicles,
        trips,
        payouts,
        paymentsMade,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const body = (await request.json()) as {
      isSuspended?: boolean;
      userMode?: 'conductor' | 'anfitrion' | 'ambos';
    };

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body.isSuspended === 'boolean') {
      updatePayload.is_suspended = body.isSuspended;
    }
    if (body.userMode && ['conductor', 'anfitrion', 'ambos'].includes(body.userMode)) {
      updatePayload.user_mode = body.userMode;
    }

    const { error } = await auth.ctx.adminClient
      .from('clients')
      .update(updatePayload)
      .eq('id', id);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
