import { Suspense } from 'react';
import ExplorePageClient from '@/components/ExplorePageClient';

export default function ExplorarPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <ExplorePageClient />
    </Suspense>
  );
}
