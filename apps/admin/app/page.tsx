import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  createAdminServiceClient,
  createServerSupabaseClient,
  isR2Configured,
} from '@ruedalo/db';
import AdminLogoutButton from '@/components/AdminLogoutButton';

export const dynamic = 'force-dynamic';

async function requireAuthenticatedAdmin() {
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
          // Ignored in Server Component
        }
      });
    },
  });

  const { data: authData } = await userClient.auth.getUser();
  if (!authData.user) {
    redirect('/login');
  }

  const adminClient = createAdminServiceClient();
  const { data: adminUser } = await adminClient
    .from('admin_users')
    .select('id, full_name, email, admin_role, is_active')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (!adminUser || !adminUser.is_active) {
    redirect('/login?error=not_admin');
  }

  return { adminUser, adminClient };
}

export default async function AdminHomePage() {
  const { adminUser, adminClient } = await requireAuthenticatedAdmin();

  const [profilesRes, vehiclesRes, bookingsRes, adminsRes] = await Promise.all([
    adminClient.from('profiles').select('id', { count: 'exact', head: true }),
    adminClient.from('vehicles').select('id', { count: 'exact', head: true }),
    adminClient.from('bookings').select('id', { count: 'exact', head: true }),
    adminClient.from('admin_users').select('id', { count: 'exact', head: true }),
  ]);

  const stats = {
    profiles: profilesRes.count ?? 0,
    vehicles: vehiclesRes.count ?? 0,
    bookings: bookingsRes.count ?? 0,
    admins: adminsRes.count ?? 0,
  };
  const r2Ready = isR2Configured();

  const modules = [
    {
      title: 'Cola de Verificación KYC',
      desc: 'Aprobación de Cédulas/Pasaportes, Licencias y Selfies desde bucket privado (URLs firmadas 60s).',
      badge: 'Etapa 2',
    },
    {
      title: 'Cola de Verificación KYV',
      desc: 'Revisión de Título de Propiedad, RCV/Póliza y fotos públicas en Cloudflare R2.',
      badge: 'Etapa 2',
    },
    {
      title: 'Operaciones y Tasa BCV',
      desc: 'Actualización de tasa BCV, validación corta de Pago Móvil / Binance USDT y comisiones.',
      badge: 'MVP #D8555',
    },
    {
      title: 'Disputas y Liquidaciones',
      desc: 'Comparativa Check-in vs Check-out, retención/liberación de depósitos y payouts a Hosts.',
      badge: 'MVP #D8555',
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#0b1020', color: '#e6ecf8' }}>
      <header
        style={{
          borderBottom: '1px solid #1e293b',
          background: '#0f172a',
          padding: '1rem 2rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <strong style={{ fontSize: '1.15rem', letterSpacing: '-0.01em' }}>
            Rentalo / Ruedalo · Backoffice Admin
          </strong>
          <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
            Sesión: {adminUser.full_name} ({adminUser.admin_role}) · {adminUser.email}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.78rem',
              padding: '0.3rem 0.7rem',
              borderRadius: '999px',
              background: 'rgba(52,211,153,0.15)',
              color: '#34d399',
              border: '1px solid rgba(52,211,153,0.35)',
            }}
          >
            PostgreSQL: Conectado
          </span>
          <span
            style={{
              fontSize: '0.78rem',
              padding: '0.3rem 0.7rem',
              borderRadius: '999px',
              background: r2Ready ? 'rgba(56,189,248,0.15)' : 'rgba(251,191,36,0.15)',
              color: r2Ready ? '#38bdf8' : '#fbbf24',
              border: `1px solid ${r2Ready ? 'rgba(56,189,248,0.35)' : 'rgba(251,191,36,0.35)'}`,
            }}
          >
            Cloudflare R2: {r2Ready ? 'Activo' : 'Parcial'}
          </span>
          <AdminLogoutButton />
        </div>
      </header>

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '2rem 1.5rem' }}>
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem',
            marginBottom: '2rem',
          }}
        >
          {[
            { label: 'Usuarios Web (profiles)', value: stats.profiles },
            { label: 'Operadores (admin_users)', value: stats.admins },
            { label: 'Vehículos', value: stats.vehicles },
            { label: 'Reservas', value: stats.bookings },
          ].map((kpi) => (
            <div
              key={kpi.label}
              style={{
                background: '#121a2e',
                border: '1px solid #273454',
                borderRadius: '12px',
                padding: '1.1rem 1.25rem',
              }}
            >
              <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>{kpi.label}</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 700, marginTop: '0.35rem' }}>
                {kpi.value}
              </div>
            </div>
          ))}
        </section>

        <h2 style={{ fontSize: '1.15rem', marginBottom: '1rem', color: '#f8fafc' }}>
          Módulos del Backoffice
        </h2>
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '1rem',
          }}
        >
          {modules.map((mod) => (
            <div
              key={mod.title}
              style={{
                background: '#121a2e',
                border: '1px solid #273454',
                borderRadius: '12px',
                padding: '1.25rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.6rem',
                }}
              >
                <strong style={{ fontSize: '1rem' }}>{mod.title}</strong>
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '6px',
                    background: '#1e293b',
                    color: '#38bdf8',
                  }}
                >
                  {mod.badge}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.86rem', color: '#94a3b8', lineHeight: 1.5 }}>
                {mod.desc}
              </p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
