import type { HealthCheckResult } from '@ruedalo/types';

/**
 * Base de configuración móvil (Expo / React Native).
 * Se inicializará con @supabase/supabase-js + expo-secure-store en la etapa móvil.
 */
export function getMobileConfigSummary(): Pick<HealthCheckResult, 'service'> {
  return { service: 'mobile' };
}
