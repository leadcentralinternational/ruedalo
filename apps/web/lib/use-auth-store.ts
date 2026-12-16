'use client';

import { useAuthContext } from '@/components/AuthProvider';

/**
 * Hook principal de autenticación y perfil de cliente web.
 * Consume el contexto singleton <AuthProvider> hidratado desde SSR para evitar
 * suscripciones duplicadas y el flash de login en vistas protegidas.
 */
export function useAuthStore() {
  return useAuthContext();
}
