export default function AdminHomePage() {
  return (
    <main style={{ maxWidth: 720, margin: '4rem auto', padding: '0 1.5rem' }}>
      <h1 style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>
        Ruedalo / Rentalo — Backoffice Administrativo
      </h1>
      <p style={{ color: '#9aa9c7', lineHeight: 1.6 }}>
        Sistema aislado de administración conectado directo a PostgreSQL (Supabase).
        En Etapa 2 se habilitará la autenticación exclusiva para{' '}
        <code>admin_users</code>, las colas de aprobación KYC/KYV con URLs firmadas
        de 60s y la gestión operativa.
      </p>
      <p style={{ marginTop: '1.5rem', fontSize: '0.9rem' }}>
        Endpoint de verificación:{' '}
        <a href="/api/health" style={{ color: '#38bdf8' }}>
          <code>/api/health</code>
        </a>
      </p>
    </main>
  );
}
