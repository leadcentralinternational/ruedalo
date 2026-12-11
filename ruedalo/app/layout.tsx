import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'RUEDALO — Alquiler de carros entre particulares',
  description:
    'Alquila carros verificados directo de sus dueños. Sin filas, con pago protegido y depósito reembolsable.',
  openGraph: {
    title: 'RUEDALO — Alquiler de carros entre particulares',
    description:
      'Alquila carros verificados directo de sus dueños. Sin filas, con pago protegido y depósito reembolsable.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RUEDALO — Alquiler de carros entre particulares',
    description:
      'Alquila carros verificados directo de sus dueños. Sin filas, con pago protegido y depósito reembolsable.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`${plusJakarta.variable} ${dmSans.variable} scroll-smooth`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-white text-[#0F1E36] font-sans antialiased selection:bg-[#00B4D8]/20 selection:text-[#0F1E36]"
      >
        {children}
      </body>
    </html>
  );
}
