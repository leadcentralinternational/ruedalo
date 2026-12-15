import { Suspense } from 'react';
import ProfilePageClient from '@/components/ProfilePageClient';

export default function PerfilPage() {
  return (
    <Suspense fallback={null}>
      <ProfilePageClient />
    </Suspense>
  );
}
