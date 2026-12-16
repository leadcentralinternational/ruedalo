import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';
import type { AdminRole } from '@ruedalo/types';

export interface AuthenticatedAdminContext {
  adminClient: ReturnType<typeof createAdminServiceClient>;
  adminRow: {
    id: string;
    email: string;
    full_name: string;
    admin_role: AdminRole;
    is_active: boolean;
  };
}

export async function requireActiveAdmin(
  allowedRoles?: AdminRole[]
): Promise<
  | { ok: true; ctx: AuthenticatedAdminContext }
  | { ok: false; response: NextResponse }
> {
  const cookieStore = await cookies();
  const userClient = createServerSupabaseClient({
    getAll() {
      return cookieStore.getAll();
    },
    setAll(cookiesToSet) {
      cookiesToSet.forEach(({ name, value, options }) => {
        try {
          cookieStore.set(name, value, options);
        } catch {
          // Ignored when headers already sent
        }
      });
    },
  });

  const { data: authData } = await userClient.auth.getUser();
  if (!authData.user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'No autenticado' },
        { status: 401 }
      ),
    };
  }

  const adminClient = createAdminServiceClient();
  const { data: adminRow, error } = await adminClient
    .from('users')
    .select('id, email, full_name, admin_role, is_active')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (error || !adminRow || !adminRow.is_active) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Acceso restringido a administradores activos' },
        { status: 403 }
      ),
    };
  }

  if (
    allowedRoles &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(adminRow.admin_role as AdminRole)
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: 'Rol administrativo sin permisos para esta acción' },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    ctx: {
      adminClient,
      adminRow: adminRow as AuthenticatedAdminContext['adminRow'],
    },
  };
}
