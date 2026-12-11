import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerSupabaseClient, isR2Configured } from '@ruedalo/db';
import type { HealthCheckResult } from '@ruedalo/types';

export async function GET() {
  const timestamp = new Date().toISOString();
  const storageStatus: HealthCheckResult['storage'] = isR2Configured()
    ? 'configured'
    : 'partial';

  try {
    const cookieStore = await cookies();
    const supabase = createServerSupabaseClient({
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          try {
            cookieStore.set(name, value, options);
          } catch {
            // Ignored in read-only route context
          }
        });
      },
    });

    const { error } = await supabase.from('admin_users').select('id').limit(1);

    if (error && error.code !== 'PGRST116') {
      const payload: HealthCheckResult = {
        ok: false,
        service: 'admin',
        postgres: 'error',
        storage: storageStatus,
        timestamp,
        detail: error.message,
      };
      return NextResponse.json(payload, { status: 503 });
    }

    const payload: HealthCheckResult = {
      ok: true,
      service: 'admin',
      postgres: 'connected',
      storage: storageStatus,
      timestamp,
    };
    return NextResponse.json(payload);
  } catch (err) {
    const payload: HealthCheckResult = {
      ok: false,
      service: 'admin',
      postgres: 'unconfigured',
      storage: storageStatus,
      timestamp,
      detail: err instanceof Error ? err.message : 'Unknown error',
    };
    return NextResponse.json(payload, { status: 503 });
  }
}
