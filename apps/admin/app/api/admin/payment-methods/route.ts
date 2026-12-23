import { NextResponse } from 'next/server';
import { requireActiveAdmin } from '@/lib/server-admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const { data, error } = await auth.ctx.adminClient
      .from('payment_methods')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    const binanceMerchantConfigured = Boolean(
      process.env.BINANCE_PAY_API_KEY?.trim() && process.env.BINANCE_PAY_SECRET_KEY?.trim()
    );
    const stripeConfigured = Boolean(
      process.env.STRIPE_SECRET_KEY?.trim() &&
        process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim()
    );
    return NextResponse.json({
      ok: true,
      items: data ?? [],
      binanceMerchantConfigured,
      stripeConfigured,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as {
      name?: string;
      fields?: { label: string; value: string }[];
      config?: {
        qr_image_url?: string | null;
        qr_payload?: string | null;
        currency?: string | null;
        prefer_dynamic_api?: boolean;
      };
    };

    const cleanName = body.name?.trim() ?? '';
    const cleanFields = (body.fields ?? [])
      .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
      .filter((f) => f.label && f.value);

    const cleanConfig: Record<string, string | boolean | null> = {};
    if (body.config && typeof body.config === 'object') {
      const qrImageUrl = body.config.qr_image_url?.trim() ?? '';
      const qrPayload = body.config.qr_payload?.trim() ?? '';
      const currency = body.config.currency?.trim().toUpperCase() ?? '';
      if (qrImageUrl) cleanConfig.qr_image_url = qrImageUrl;
      if (qrPayload) cleanConfig.qr_payload = qrPayload;
      if (currency) cleanConfig.currency = currency;
      if (typeof body.config.prefer_dynamic_api === 'boolean') {
        cleanConfig.prefer_dynamic_api = body.config.prefer_dynamic_api;
      }
    }

    if (cleanName.length < 2 || cleanFields.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Ingresa un nombre de método y al menos un campo con título y contenido.' },
        { status: 400 }
      );
    }

    // Si ya existe un método con el mismo nombre (vinculado a Configuración), actualizamos sus campos en lugar de duplicarlo
    const { data: existing } = await auth.ctx.adminClient
      .from('payment_methods')
      .select('id')
      .ilike('name', cleanName)
      .maybeSingle();

    const now = new Date().toISOString();
    const { data, error } = existing
      ? await auth.ctx.adminClient
          .from('payment_methods')
          .update({
            name: cleanName,
            fields_json: cleanFields,
            config_json: cleanConfig,
            is_active: true,
            updated_at: now,
          })
          .eq('id', existing.id)
          .select('*')
          .single()
      : await auth.ctx.adminClient
          .from('payment_methods')
          .insert({
            name: cleanName,
            fields_json: cleanFields,
            config_json: cleanConfig,
            is_active: true,
            created_by: auth.ctx.adminRow.id,
          })
          .select('*')
          .single();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, item: data, updated: Boolean(existing) });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as { id?: string; is_active?: boolean };
    if (!body.id || typeof body.is_active !== 'boolean') {
      return NextResponse.json({ ok: false, error: 'Datos inválidos' }, { status: 400 });
    }

    const { error } = await auth.ctx.adminClient
      .from('payment_methods')
      .update({ is_active: body.is_active, updated_at: new Date().toISOString() })
      .eq('id', body.id);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireActiveAdmin();
    if (!auth.ok) return auth.response;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ ok: false, error: 'Falta id' }, { status: 400 });
    }

    const { error } = await auth.ctx.adminClient
      .from('payment_methods')
      .delete()
      .eq('id', id);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error interno' },
      { status: 500 }
    );
  }
}
