import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Rentalo / Ruedalo — Backoffice Administrativo',
  description: 'Panel administrativo aislado conectado directamente a PostgreSQL (Supabase).',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#0b1020', color: '#e6ecf8' }}>
        {children}
      </body>
    </html>
  );
}
