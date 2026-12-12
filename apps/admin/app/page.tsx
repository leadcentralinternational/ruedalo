import { createAdminServiceClient, isR2Configured } from '@ruedalo/db';

export const dynamic = 'force-dynamic';

async function getDashboardStats() {
  try {
    const supabase = createAdminServiceClient();
    const [profilesRes, vehiclesRes, bookingsRes, adminsRes] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.from('vehicles').select('id', { count: 'exact', head: true }),
      supabase.from('bookings').select('id', { count: 'exact', head: true }),
      supabase.from('admin_users').select('id', { count: 'exact', head: true }),
    ]);

    return {
      connected: true,
      profiles: profilesRes.count ?? 0,
      vehicles: vehiclesRes.count ?? 0,
      bookings: bookingsRes.count ?? 0,
      admins: adminsRes.count ?? 0,
    };
  } catch {
    return {
      connected: false,
      profiles: 0,
      vehicles: 0,
      bookings: 0,
      admins: 0,
    };
  }
}

export default async function AdminHomePage() {
  const stats = await getDashboardStats();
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
            Sistema aislado conectado directo a PostgreSQL (Supabase)
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <span
            style={{
              fontSize: '0.78rem',
              padding: '0.3rem 0.7rem',
              borderRadius: '999px',
              background: stats.connected ? 'rgba(52,211,153,0.15)' : 'rgba(251,113,133,0.15)',
              color: stats.connected ? '#34d399' : '#fb7185',
              border: `1px solid ${stats.connected ? 'rgba(52,211,153,0.35)' : 'rgba(251,113,133,0.35)'}`,
            }}
          >
            PostgreSQL: {stats.connected ? 'Conectado' : 'Sin conexión'}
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
          <a
            href="/login"
            style={{
              fontSize: '0.8rem',
              color: '#0b1020',
              background: '#38bdf8',
              fontWeight: 600,
              textDecoration: 'none',
              padding: '0.35rem 0.8rem',
              borderRadius: '8px',
            }}
          >
            {stats.admins === 0 ? 'Registrar 1er Admin' : 'Iniciar sesión'}
          </a>
          <a
            href="/api/health"
            style={{
              fontSize: '0.8rem',
              color: '#38bdf8',
              textDecoration: 'none',
              padding: '0.3rem 0.7rem',
              border: '1px solid #334155',
              borderRadius: '8px',
            }}
          >
            /api/health
          </a>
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
