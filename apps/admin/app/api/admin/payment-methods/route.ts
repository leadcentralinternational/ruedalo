import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createAdminServiceClient, createServerSupabaseClient } from '@ruedalo/db';

export const dynamic = 'force-dynamic';

async function getActiveAdmin() {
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
          // Ignored
        }
      });
    },
  });

  const { data: authData } = await userClient.auth.getUser();
  if (!authData.user) return null;

  const adminClient = createAdminServiceClient();
  const { data: adminRow } = await adminClient
    .from('users')
    .select('id, is_active')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (!adminRow || !adminRow.is_active) return null;
  return { adminId: adminRow.id, adminClient };
}

export async function GET() {
  const ctx = await getActiveAdmin();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 403 });
  }

  const { data, error } = await ctx.adminClient
    .from('payment_methods')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, items: data ?? [] });
}

export async function POST(request: Request) {
  const ctx = await getActiveAdmin();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 403 });
  }

  const body = (await request.json()) as {
    name?: string;
    fields?: { label: string; value: string }[];
  };

  if (!body.name?.trim()) {
    return NextResponse.json({ ok: false, error: 'Nombre requerido' }, { status: 400 });
  }

  const cleanFields = (body.fields ?? [])
    .filter((f) => f.label?.trim() && f.value?.trim())
    .map((f) => ({ label: f.label.trim(), value: f.value.trim() }));

  if (cleanFields.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'Agrega al menos un campo con título y contenido' },
      { status: 400 }
    );
  }

  const { data, error } = await ctx.adminClient
    .from('payment_methods')
    .insert({
      name: body.name.trim(),
      fields_json: cleanFields,
      is_active: true,
      created_by: ctx.adminId,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, item: data });
}

export async function DELETE(request: Request) {
  const ctx = await getActiveAdmin();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ ok: false, error: 'ID requerido' }, { status: 400 });
  }

  const { error } = await ctx.adminClient
    .from('payment_methods')
    .delete()
    .eq('id', id);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
