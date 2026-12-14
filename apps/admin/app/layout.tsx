import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RUEDALO Admin — Backoffice Operativo',
  description: 'Panel administrativo aislado conectado directamente a PostgreSQL (Supabase).',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className="bg-[#F8FAFC] text-[#0F1E36] antialiased">{children}</body>
    </html>
  );
}
