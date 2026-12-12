import { NextResponse } from 'next/server';
import { createAdminServiceClient } from '@ruedalo/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const adminClient = createAdminServiceClient();
    const { count, error } = await adminClient
      .from('admin_users')
      .select('id', { count: 'exact', head: true });

    if (error) {
      return NextResponse.json({ canBootstrap: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      canBootstrap: (count ?? 0) === 0,
      adminCount: count ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      { canBootstrap: false, error: err instanceof Error ? err.message : 'Error' },
      { status: 500 }
    );
  }
}
