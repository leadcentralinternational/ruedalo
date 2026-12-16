import { createBrowserClient, createServerClient, type CookieMethodsServer } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function getPublicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en el entorno.'
    );
  }
  return { url, publishableKey };
}

let browserSupabaseSingleton: SupabaseClient | null = null;

/** Cliente Supabase singleton para navegador (apps/web y apps/admin). */
export function createBrowserSupabaseClient() {
  const { url, publishableKey } = getPublicEnv();
  if (typeof window !== 'undefined') {
    if (!browserSupabaseSingleton) {
      browserSupabaseSingleton = createBrowserClient(url, publishableKey);
    }
    return browserSupabaseSingleton;
  }
  return createBrowserClient(url, publishableKey);
}

/** Cliente Supabase SSR para Server Components, Server Actions y Route Handlers. */
export function createServerSupabaseClient(cookies: CookieMethodsServer) {
  const { url, publishableKey } = getPublicEnv();
  return createServerClient(url, publishableKey, { cookies });
}

/**
 * Cliente privilegiado exclusivo de servidor (apps/admin o scripts).
 * Nunca debe importarse en código cliente ni exponerse con NEXT_PUBLIC_.
 */
export function createAdminServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !secretKey) {
    throw new Error(
      'Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SECRET_KEY para operaciones privilegiadas.'
    );
  }

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Genera una URL firmada temporal (por defecto 60 segundos según SRS)
 * para buckets privados de Supabase Storage (KYC, KYV, recibos, inspecciones, contratos).
 */
export async function createSignedPrivateUrl(
  client: SupabaseClient,
  bucket: string,
  storagePath: string,
  expiresInSeconds = 60
) {
  return client.storage.from(bucket).createSignedUrl(storagePath, expiresInSeconds);
}
