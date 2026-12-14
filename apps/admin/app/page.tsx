import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';
import AdminDashboardShell from '@/components/admin/AdminDashboardShell';

export const dynamic = 'force-dynamic';

async function requireAuthenticatedAdmin() {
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
          // Ignored in Server Component
        }
      });
    },
  });

  const { data: authData } = await userClient.auth.getUser();
  if (!authData.user) {
    redirect('/login');
  }

  const adminClient = createAdminServiceClient();
  const { data: adminUser } = await adminClient
    .from('admin_users')
    .select('id, full_name, email, admin_role, is_active')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (!adminUser || !adminUser.is_active) {
    redirect('/login?error=not_admin');
  }

  return adminUser;
}

export default async function AdminHomePage() {
  const adminUser = await requireAuthenticatedAdmin();

  return (
    <AdminDashboardShell
      adminUser={{
        fullName: adminUser.full_name,
        email: adminUser.email,
        role: adminUser.admin_role,
      }}
    />
  );
}
