import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';
import { getDocTypeLabel } from '@ruedalo/types';
import type {
  AdminBooking,
  AdminDecisionStatus,
  AdminUserRecord,
  AdminVehicle,
  KycReviewItem,
} from '@/lib/admin-logic';

export const dynamic = 'force-dynamic';

function mapKycStatus(status?: string | null): AdminDecisionStatus {
  if (status === 'approved') return 'verificado';
  if (status === 'rejected') return 'rechazado';
  if (status === 'pending_review') return 'en_revision';
  return 'pendiente';
}

export async function GET() {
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

    const [profilesRes, kycDocsRes, vehiclesRes, vehicleDocsRes, vehiclePhotosRes, bookingsRes, authUsersRes] =
      await Promise.all([
        adminClient.from('clients').select('*').order('created_at', { ascending: false }),
        adminClient.from('kyc_documents').select('*').order('created_at', { ascending: false }),
        adminClient.from('vehicles').select('*').order('created_at', { ascending: false }),
        adminClient.from('vehicle_documents').select('*').order('created_at', { ascending: false }),
        adminClient.from('vehicle_photos').select('*').order('sort_order', { ascending: true }),
        adminClient.from('bookings').select('*').order('created_at', { ascending: false }),
        adminClient.auth.admin.listUsers({ perPage: 200 }),
      ]);

    const emailById = new Map<string, string>();
    for (const u of authUsersRes.data?.users ?? []) {
      if (u.email) emailById.set(u.id, u.email);
    }

    const profiles = profilesRes.data ?? [];
    const kycDocs = kycDocsRes.data ?? [];
    const rawVehicles = vehiclesRes.data ?? [];
    const vehicleDocs = vehicleDocsRes.data ?? [];
    const vehiclePhotos = vehiclePhotosRes.data ?? [];
    const rawBookings = bookingsRes.data ?? [];

    const profileMap = new Map(profiles.map((p) => [p.id, p]));

    const users: AdminUserRecord[] = profiles.map((p) => {
      const hostVehicles = rawVehicles.filter((v) => v.host_id === p.id);
      const userBookings = rawBookings.filter(
        (b) => b.guest_id === p.id || b.host_id === p.id
      );
      return {
        id: p.id,
        fullName: p.full_name || 'Sin nombre',
        email: emailById.get(p.id) ?? '',
        phone: p.phone_whatsapp ?? '',
        city: p.city ?? 'Venezuela',
        role: p.user_mode ?? 'ambos',
        kycStatus: mapKycStatus(p.kyc_status),
        accountStatus: p.is_suspended ? 'Suspendida' : 'Activa',
        tripsCompleted: userBookings.filter((b) => b.status === 'completed' || b.status === 'closed').length,
        vehiclesCount: hostVehicles.length,
        totalVolumeUsd: userBookings.reduce((acc, b) => acc + Number(b.total_payable_usd || 0), 0),
        joinedAt: String(p.created_at ?? '').slice(0, 10),
      };
    });

    const vehicles: AdminVehicle[] = rawVehicles.map((v) => {
      const cover = vehiclePhotos.find((ph) => ph.vehicle_id === v.id && ph.is_cover) ??
        vehiclePhotos.find((ph) => ph.vehicle_id === v.id);
      const host = profileMap.get(v.host_id);
      return {
        id: v.id,
        title: `${v.make} ${v.model}`,
        brand: v.make,
        model: v.model,
        year: v.year,
        category: v.body_type === '4x4' ? '4x4' : v.body_type === 'suv' ? 'SUV' : 'Sedán',
        city: v.city,
        airportDelivery: Boolean(v.airport_delivery_available),
        dailyRate: Number(v.daily_rate_usd),
        depositAmount: Number(v.security_deposit_usd),
        rating: 5.0,
        tripsCount: 0,
        seats: v.seats,
        transmission: v.transmission === 'automatic' ? 'Automático' : 'Sincrónico',
        fuel: v.fuel_type ?? 'Gasolina',
        mileagePolicy: '300 km/día incluidos',
        imageUrl: cover?.public_url?.startsWith('http')
          ? cover.public_url
          : '/images/car_velar_4x4.jpg',
        hostName: host?.full_name ?? 'Anfitrión',
        hostTrips: 0,
        hostResponseMinutes: 15,
        instantBook: false,
        pickupZone: v.zone || v.city,
        description: '',
        features: [],
        plateNumber: v.plate,
        operationalStatus:
          v.status === 'approved'
            ? 'Activo'
            : v.status === 'paused'
              ? 'Pausado'
              : 'En revisión',
        documentStatus: mapKycStatus(
          v.status === 'approved'
            ? 'approved'
            : v.status === 'rejected'
              ? 'rejected'
              : 'pending_review'
        ),
        insuranceProvider: 'Por validar',
        monthlyRevenueUsd: 0,
      };
    });

    // Cola KYC (Identidad) basada en clients con kyc_documents o kyc_status != not_submitted
    const identityVerifications: KycReviewItem[] = profiles
      .filter((p) => p.kyc_status !== 'not_submitted' || kycDocs.some((d) => d.user_id === p.id))
      .map((p) => {
        const userDocs = kycDocs
          .filter((d) => d.user_id === p.id)
          .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
        const latestByType = new Map<string, (typeof userDocs)[number]>();
        for (const doc of userDocs) {
          if (!latestByType.has(doc.doc_type)) {
            latestByType.set(doc.doc_type, doc);
          }
        }
        const docs = Array.from(latestByType.values());
        return {
          id: p.id,
          kind: 'identidad',
          applicantName: p.full_name || 'Usuario',
          applicantEmail: emailById.get(p.id) ?? '',
          city: p.city ?? 'Venezuela',
          roleLabel: p.user_mode ?? 'ambos',
          subjectTitle: `KYC · ${p.full_name || emailById.get(p.id) || 'Usuario'}`,
          documentCode: `${p.national_id_type ?? 'V'}-${p.national_id_number ?? 'Pendiente'}`,
          expiryDate: p.driver_license_expires_at ?? 'Por verificar',
          submittedAt: String(p.updated_at ?? p.created_at ?? '').slice(0, 10),
          status: mapKycStatus(p.kyc_status),
          reviewerNote: p.kyc_rejection_reason ?? undefined,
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

    // Cola KYV (Vehículos)
    const vehicleVerifications: KycReviewItem[] = rawVehicles.map((v) => {
      const host = profileMap.get(v.host_id);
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
          v.status === 'approved'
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
      const guest = profileMap.get(b.guest_id);
      const host = profileMap.get(b.host_id);
      return {
        id: b.id,
        code: b.booking_code,
        vehicleId: b.vehicle_id,
        vehicleTitle: veh ? `${veh.make} ${veh.model}` : 'Vehículo',
        vehicleImage: '/images/car_velar_4x4.jpg',
        city: veh?.city ?? 'Venezuela',
        hostName: host?.full_name ?? 'Anfitrión',
        driverName: guest?.full_name ?? 'Conductor',
        driverEmail: emailById.get(b.guest_id) ?? '',
        driverPhone: guest?.phone_whatsapp ?? '',
        driverLicense: guest?.driver_license_number ?? '',
        startDate: String(b.created_at ?? '').slice(0, 10),
        endDate: String(b.created_at ?? '').slice(0, 10),
        days: b.days_count,
        dailyRate: Number(b.daily_rate_usd),
        protectionPlan: 'basica',
        paymentMethod: 'Pago Móvil',
        baseSubtotal: Number(b.subtotal_usd),
        protectionTotal: 0,
        serviceFee: Number(b.guest_service_fee_usd),
        hostPayoutAmount: Number(b.host_net_payout_usd),
        platformRevenue: Number(b.host_commission_usd) + Number(b.guest_service_fee_usd),
        tripTotal: Number(b.total_payable_usd),
        refundableDeposit: Number(b.security_deposit_usd),
        totalDueNow: Number(b.total_payable_usd),
        status: b.status === 'in_progress' ? 'En curso' : b.status === 'completed' || b.status === 'closed' ? 'Completada' : b.status === 'disputed' ? 'Incidencia' : b.status === 'cancelled' ? 'Cancelada' : 'Confirmada',
        depositStatus: 'En custodia',
        payoutStatus: 'Pendiente',
        createdAt: String(b.created_at ?? '').slice(0, 10),
      };
    });

    return NextResponse.json({
      ok: true,
      users,
      vehicles,
      verifications: [...identityVerifications, ...vehicleVerifications],
      bookings,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
