import { Suspense } from 'react';
import AuthPageClient from '@/components/AuthPageClient';

export default function RegistroPage() {
  return (
    <Suspense fallback={null}>
      <AuthPageClient mode="register" />
    </Suspense>
  );
}
