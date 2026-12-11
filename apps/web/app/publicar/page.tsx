import { Suspense } from 'react';
import PublishCarPageClient from '@/components/PublishCarPageClient';

export default function PublicarPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <PublishCarPageClient />
    </Suspense>
  );
}
