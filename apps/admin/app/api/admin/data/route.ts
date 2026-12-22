import { NextResponse } from 'next/server';
import { getDocTypeLabel } from '@ruedalo/types';
import { requireActiveAdmin } from '@/lib/server-admin-auth';
import { normalizeFuelType, resolveVehiclePhotoUrl } from '@/lib/rental-logic';
import type {
  AdminBooking,
  AdminBookingStatus,
  AdminDecisionStatus,
  AdminUserRecord,
  AdminVehicle,
  KycReviewItem,
  PlatformSettings,
} from '@/lib/admin-logic';

export const dynamic = 'force-dynamic';

function mapKycStatus(status?: string | null): AdminDecisionStatus {
  if (status === 'approved') return 'verificado';
  if (status === 'rejected') return 'rechazado';
  if (status === 'pending_review') return 'en_revision';
  return 'pendiente';
}

function parseTripRange(rangeVal: unknown, fallbackDate: string): { start: string; end: string } {
  const match = String(rangeVal ?? '').match(/^[\[(]([^,]+),([^)\]]+)[\])]$/);
  if (!match) return { start: fallbackDate, end: fallbackDate };
  const start = match[1].replace(/"/g, '').trim().slice(0, 10) || fallbackDate;
  const end = match[2].replace(/"/g, '').trim().slice(0, 10) || fallbackDate;
  return { start, end };
}

function mapBookingStatus(dbStatus?: string | null): AdminBookingStatus {
  switch (dbStatus) {
    case 'in_progress':
      return 'En curso';
    case 'completed':
    case 'closed':
      return 'Completada';
    case 'disputed':
      return 'Incidencia';
    case 'cancelled':
    case 'rejected':
    case 'expired':
      return 'Cancelada';
    case 'confirmed':
      return 'Confirmada';
    default:
      return 'Confirmada';
  }
}

export async function GET() {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;
    const { adminClient } = auth.ctx;

    const [
      clientsRes,
      kycDocsRes,
      vehiclesRes,
      vehicleDocsRes,
      vehiclePhotosRes,
      bookingsRes,
      paymentsRes,
      payoutsRes,
      disputesRes,
      settingsRes,
      authUsersRes,
    ] = await Promise.all([
      adminClient.from('clients').select('*').order('created_at', { ascending: false }),
      adminClient.from('kyc_documents').select('*').order('created_at', { ascending: false }),
      adminClient.from('vehicles').select('*').order('created_at', { ascending: false }),
      adminClient.from('vehicle_documents').select('*').order('created_at', { ascending: false }),
      adminClient.from('vehicle_photos').select('*').order('sort_order', { ascending: true }),
      adminClient.from('bookings').select('*').order('created_at', { ascending: false }),
      adminClient.from('payments').select('*').order('created_at', { ascending: false }),
      adminClient.from('payouts').select('*').order('created_at', { ascending: false }),
      adminClient.from('disputes').select('*').order('created_at', { ascending: false }),
      adminClient.from('system_settings').select('key, value_json').eq('key', 'platform_settings').maybeSingle(),
      adminClient.auth.admin.listUsers({ perPage: 1000 }),
    ]);

    const emailById = new Map<string, string>();
    for (const u of authUsersRes.data?.users ?? []) {
      if (u.email) emailById.set(u.id, u.email);
    }

    const clients = clientsRes.data ?? [];
    const kycDocs = kycDocsRes.data ?? [];
    const rawVehicles = vehiclesRes.data ?? [];
    const vehicleDocs = vehicleDocsRes.data ?? [];
    const vehiclePhotos = vehiclePhotosRes.data ?? [];
    const rawBookings = bookingsRes.data ?? [];
    const rawPayments = paymentsRes.data ?? [];
    const rawPayouts = payoutsRes.data ?? [];
    const rawDisputes = disputesRes.data ?? [];

    const clientMap = new Map(clients.map((c) => [c.id, c]));

    const users: AdminUserRecord[] = clients.map((c) => {
      const hostVehicles = rawVehicles.filter((v) => v.host_id === c.id);
      const paidBookings = rawBookings.filter(
        (b) =>
          (b.guest_id === c.id || b.host_id === c.id) &&
          ['confirmed', 'in_progress', 'completed', 'closed'].includes(b.status)
      );
      const composedName =
        [c.first_name, c.last_name].filter(Boolean).join(' ').trim() ||
        c.full_name ||
        'Sin nombre';
      return {
        id: c.id,
        fullName: composedName,
        email: emailById.get(c.id) ?? '',
        phone: c.phone_whatsapp ?? '',
        city: c.city ?? 'Venezuela',
        role: c.user_mode ?? 'ambos',
        kycStatus: mapKycStatus(c.kyc_status),
        identityStatus: mapKycStatus(c.identity_status),
        drivingStatus: mapKycStatus(c.driving_status),
        accountStatus: c.is_suspended ? 'Suspendida' : 'Activa',
        tripsCompleted: paidBookings.filter((b) => b.status === 'completed' || b.status === 'closed').length,
        vehiclesCount: hostVehicles.length,
        totalVolumeUsd: paidBookings.reduce(
          (acc, b) => acc + Math.max(0, Number(b.total_payable_usd || 0) - Number(b.security_deposit_usd || 0)),
          0
        ),
        joinedAt: String(c.created_at ?? '').slice(0, 10),
      };
    });

    const vehicles: AdminVehicle[] = rawVehicles.map((v) => {
      const vehPhotoList = vehiclePhotos
        .filter((ph) => ph.vehicle_id === v.id)
        .slice()
        .sort((a, b) =>
          a.is_cover === b.is_cover
            ? Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0)
            : a.is_cover
              ? -1
              : 1
        );
      const resolvedPhotos = vehPhotoList
        .map((ph) => resolveVehiclePhotoUrl(ph.public_url, ph.object_key))
        .filter((u): u is string => Boolean(u));
      const coverUrl = resolvedPhotos[0] ?? '';
      const host = clientMap.get(v.host_id);
      const vehBookings = rawBookings.filter(
        (b) => b.vehicle_id === v.id && ['confirmed', 'in_progress', 'completed', 'closed'].includes(b.status)
      );
      const fuel = normalizeFuelType(v.fuel_type as string | null | undefined);
      const category =
        fuel === 'Eléctrico'
          ? 'Eléctricos'
          : v.body_type === '4x4' || v.body_type === 'pickup'
            ? '4x4'
            : v.body_type === 'suv' || v.body_type === 'van'
              ? 'SUV'
              : 'Sedán';

      return {
        id: v.id,
        title: `${v.make} ${v.model}`,
        brand: v.make,
        model: v.model,
        year: v.year,
        category,
        city: v.city,
        airportDelivery: Boolean(v.airport_delivery_available),
        dailyRate: Number(v.daily_rate_usd),
        depositAmount: Number(v.security_deposit_usd),
        rating: 5.0,
        tripsCount: vehBookings.length,
        seats: Number(v.seats ?? 5),
        transmission: v.transmission === 'automatic' ? 'Automático' : 'Sincrónico',
        fuel,
        mileagePolicy: `${Number(v.daily_km_limit ?? 300)} km/día incluidos`,
        imageUrl: coverUrl,
        images: resolvedPhotos,
        hostName: host?.full_name ?? 'Anfitrión',
        hostTrips: vehBookings.length,
        hostResponseMinutes: 15,
        instantBook: false,
        pickupZone: v.zone ?? v.city,
        description: String(v.description ?? ''),
        features: ['Verificado en RUEDALO'],
        plateNumber: v.plate,
        operationalStatus:
          v.status === 'approved'
            ? 'Activo'
            : v.status === 'paused' || v.status === 'suspended'
              ? 'Pausado'
              : 'En revisión',
        documentStatus: mapKycStatus(
          v.status === 'approved' || v.status === 'paused' || v.status === 'price_pending_host'
            ? 'approved'
            : v.status === 'rejected'
              ? 'rejected'
              : 'pending_review'
        ),
        insuranceProvider: 'Por validar',
        monthlyRevenueUsd: vehBookings.reduce((acc, b) => acc + Number(b.subtotal_usd || 0), 0),
      };
    });

    const LEVEL1_DOC_TYPES = new Set(['id_front', 'id_back', 'selfie_with_id']);
    const LEVEL2_DOC_TYPES = new Set(['license_front', 'license_back', 'medical_cert']);

    const identityVerifications: KycReviewItem[] = clients
      .filter(
        (c) =>
          (c.identity_status && c.identity_status !== 'not_submitted') ||
          kycDocs.some((d) => d.user_id === c.id && LEVEL1_DOC_TYPES.has(d.doc_type))
      )
      .map((c) => {
        const userDocs = kycDocs
          .filter((d) => d.user_id === c.id && LEVEL1_DOC_TYPES.has(d.doc_type))
          .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
        const latestByType = new Map<string, (typeof userDocs)[number]>();
        for (const doc of userDocs) {
          if (!latestByType.has(doc.doc_type)) {
            latestByType.set(doc.doc_type, doc);
          }
        }
        const docs = Array.from(latestByType.values());
        const fullName =
          [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || c.full_name || 'Usuario';
        return {
          id: c.id,
          entityId: c.id,
          kind: 'identidad',
          applicantName: fullName,
          applicantEmail: emailById.get(c.id) ?? '',
          city: c.city ?? 'Venezuela',
          roleLabel: 'Nivel 1 · Publicar carros',
          subjectTitle: `Nivel 1 (Identidad) · ${fullName}`,
          documentCode: `${c.national_id_type ?? 'V'}-${c.national_id_number ?? 'Pendiente'}`,
          expiryDate: c.national_id_expires_at ?? 'Por verificar',
          submittedAt: String(c.updated_at ?? c.created_at ?? '').slice(0, 10),
          status: mapKycStatus(c.identity_status),
          reviewerNote: c.identity_rejection_reason ?? undefined,
          checklist: docs.map((d) => ({
            id: d.id,
            label: getDocTypeLabel(d.doc_type),
            value: d.status,
            docStatus: d.status,
            reviewerNote: (d as { reviewer_note?: string | null }).reviewer_note ?? undefined,
            expiresAt: (d as { expires_at?: string | null }).expires_at ?? undefined,
            metadata:
              ((d as { metadata_json?: Record<string, unknown> | null }).metadata_json as
                | KycReviewItem['checklist'][number]['metadata']
                | undefined) ?? null,
            fileName: d.storage_path.split('/').pop() ?? d.storage_path,
            bucket: 'kyc-documents',
            storagePath: d.storage_path,
          })),
        };
      });

    const drivingVerifications: KycReviewItem[] = clients
      .filter(
        (c) =>
          (c.driving_status && c.driving_status !== 'not_submitted') ||
          kycDocs.some((d) => d.user_id === c.id && LEVEL2_DOC_TYPES.has(d.doc_type))
      )
      .map((c) => {
        const userDocs = kycDocs
          .filter((d) => d.user_id === c.id && LEVEL2_DOC_TYPES.has(d.doc_type))
          .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
        const latestByType = new Map<string, (typeof userDocs)[number]>();
        for (const doc of userDocs) {
          if (!latestByType.has(doc.doc_type)) {
            latestByType.set(doc.doc_type, doc);
          }
        }
        const docs = Array.from(latestByType.values());
        const fullName =
          [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || c.full_name || 'Usuario';
        return {
          id: `driving:${c.id}`,
          entityId: c.id,
          kind: 'conduccion',
          applicantName: fullName,
          applicantEmail: emailById.get(c.id) ?? '',
          city: c.city ?? 'Venezuela',
          roleLabel: 'Nivel 2 · Alquilar carros',
          subjectTitle: `Nivel 2 (Conducción) · ${fullName}`,
          documentCode: c.driver_license_number
            ? `${c.driver_license_number}${c.driver_license_grade ? ` (${c.driver_license_grade})` : ''}`
            : 'Licencia pendiente',
          expiryDate:
            c.driver_license_expires_at ?? c.medical_cert_expires_at ?? 'Por verificar',
          submittedAt: String(c.updated_at ?? c.created_at ?? '').slice(0, 10),
          status: mapKycStatus(c.driving_status),
          reviewerNote: c.driving_rejection_reason ?? undefined,
          checklist: docs.map((d) => ({
            id: d.id,
            label: getDocTypeLabel(d.doc_type),
            value: d.status,
            docStatus: d.status,
            reviewerNote: (d as { reviewer_note?: string | null }).reviewer_note ?? undefined,
            expiresAt: (d as { expires_at?: string | null }).expires_at ?? undefined,
            fileName: d.storage_path.split('/').pop() ?? d.storage_path,
            bucket: 'kyc-documents',
            storagePath: d.storage_path,
          })),
        };
      });

    const vehicleVerifications: KycReviewItem[] = rawVehicles
      .filter((v) => v.status !== 'draft')
      .map((v) => {
        const host = clientMap.get(v.host_id);
        const rawVehDocs = vehicleDocs
          .filter((d) => d.vehicle_id === v.id)
          .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
        const latestVehDocs = new Map<string, (typeof rawVehDocs)[number]>();
        for (const doc of rawVehDocs) {
          if (!latestVehDocs.has(doc.doc_type)) {
            latestVehDocs.set(doc.doc_type, doc);
          }
        }
        const docs = Array.from(latestVehDocs.values());
        return {
          id: v.id,
          kind: 'vehiculo',
          applicantName: host?.full_name ?? 'Anfitrión',
          applicantEmail: emailById.get(v.host_id) ?? '',
          city: v.city,
          roleLabel: 'Anfitrión',
          subjectTitle: `KYV · ${v.make} ${v.model} (${v.year})`,
          documentCode: v.plate,
          expiryDate: docs[0]?.expires_at ?? 'Por verificar',
          submittedAt: String(v.created_at ?? '').slice(0, 10),
          dailyRateUsd: Number(v.daily_rate_usd ?? 0),
          status: mapKycStatus(
            v.status === 'approved' || v.status === 'paused' || v.status === 'price_pending_host'
              ? 'approved'
              : v.status === 'rejected'
                ? 'rejected'
                : 'pending_review'
          ),
          reviewerNote: v.kyv_rejection_reason ?? undefined,
          checklist: docs.map((d) => ({
            id: d.id,
            label: getDocTypeLabel(d.doc_type),
            value: d.status,
            docStatus: d.status,
            reviewerNote: (d as { reviewer_note?: string | null }).reviewer_note ?? undefined,
            expiresAt: d.expires_at ?? undefined,
            fileName: d.storage_path.split('/').pop() ?? d.storage_path,
            bucket: 'kyv-documents',
            storagePath: d.storage_path,
          })),
        };
      });

    const bookings: AdminBooking[] = rawBookings.map((b) => {
      const veh = rawVehicles.find((v) => v.id === b.vehicle_id);
      const cover =
        vehiclePhotos.find((ph) => ph.vehicle_id === b.vehicle_id && ph.is_cover) ??
        vehiclePhotos.find((ph) => ph.vehicle_id === b.vehicle_id);
      const guest = clientMap.get(b.guest_id);
      const host = clientMap.get(b.host_id);
      const payment = rawPayments.find((p) => p.booking_id === b.id);
      const hostPayout = rawPayouts.find(
        (po) => po.booking_id === b.id && po.payout_type === 'host_settlement'
      );
      const depositRefund = rawPayouts.find(
        (po) => po.booking_id === b.id && po.payout_type === 'deposit_refund'
      );
      const dispute = rawDisputes.find((d) => d.booking_id === b.id);
      const fallbackDate = String(b.created_at ?? '').slice(0, 10);
      const range = parseTripRange(b.trip_range, fallbackDate);

      const depositUsd = Number(b.security_deposit_usd ?? 0);
      const totalDueNow = Number(b.total_payable_usd ?? 0);
      const tripTotal = Math.max(0, totalDueNow - depositUsd);
      const isCancelledOrUnpaid = ['requested', 'pending_payment', 'payment_under_review', 'cancelled', 'rejected', 'expired'].includes(b.status);

      return {
        id: b.id,
        code: b.booking_code,
        vehicleId: b.vehicle_id,
        vehicleTitle: veh ? `${veh.make} ${veh.model}` : 'Vehículo',
        vehicleImage:
          resolveVehiclePhotoUrl(cover?.public_url, cover?.object_key) ?? '',
        city: veh?.city ?? 'Venezuela',
        hostName: host?.full_name ?? 'Anfitrión',
        driverName: guest?.full_name ?? 'Conductor',
        driverEmail: emailById.get(b.guest_id) ?? '',
        driverPhone: guest?.phone_whatsapp ?? '',
        driverLicense: guest?.driver_license_number ?? '',
        startDate: range.start,
        endDate: range.end,
        days: b.days_count,
        dailyRate: Number(b.daily_rate_usd),
        protectionPlan: Number(b.extras_usd ?? 0) > 0 ? 'estandar' : 'basica',
        paymentMethod: (payment?.method ?? 'Zelle') as AdminBooking['paymentMethod'],
        baseSubtotal: Number(b.subtotal_usd),
        protectionTotal: Number(b.extras_usd ?? 0),
        serviceFee: Number(b.guest_service_fee_usd),
        hostPayoutAmount: Number(b.host_net_payout_usd),
        platformRevenue: Number(b.host_commission_usd) + Number(b.guest_service_fee_usd),
        tripTotal,
        refundableDeposit: depositUsd,
        totalDueNow,
        status: mapBookingStatus(b.status),
        depositStatus:
          dispute && Number(dispute.retained_deposit_usd ?? 0) > 0
            ? 'Retenido'
            : depositRefund?.status === 'completed' || isCancelledOrUnpaid
              ? 'Reembolsado'
              : 'En custodia',
        payoutStatus: hostPayout?.status === 'completed' ? 'Liquidado' : 'Pendiente',
        payoutReference: hostPayout?.reference_code ?? undefined,
        incidentNote: dispute?.description ?? b.cancellation_reason ?? undefined,
        createdAt: fallbackDate,
      };
    });

    const settings = (settingsRes.data?.value_json as PlatformSettings | undefined) ?? null;

    return NextResponse.json({
      ok: true,
      users,
      vehicles,
      verifications: [...identityVerifications, ...drivingVerifications, ...vehicleVerifications],
      bookings,
      settings,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
