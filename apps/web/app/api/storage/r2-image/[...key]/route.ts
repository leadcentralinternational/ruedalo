import { NextResponse } from 'next/server';
import { getR2Object, isR2Configured } from '@ruedalo/db';

export const runtime = 'nodejs';

export async function GET(
  request: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  if (!isR2Configured()) {
    return NextResponse.json(
      { ok: false, error: 'Cloudflare R2 no está configurado.' },
      { status: 503 }
    );
  }

  try {
    const { key } = await context.params;
    const objectKey = (key ?? []).join('/');

    const isAllowedPrefix =
      objectKey.startsWith('vehicles/') || objectKey.startsWith('payment-methods/');

    if (!isAllowedPrefix || objectKey.includes('..') || objectKey.includes('\\')) {
      return NextResponse.json({ ok: false, error: 'Ruta de imagen inválida.' }, { status: 400 });
    }

    const obj = await getR2Object(objectKey);
    if (!obj.Body) {
      return NextResponse.json({ ok: false, error: 'Imagen no encontrada.' }, { status: 404 });
    }

    const ifNoneMatch = request.headers.get('if-none-match');
    if (ifNoneMatch && obj.ETag && ifNoneMatch === obj.ETag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: obj.ETag,
          'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
          'CDN-Cache-Control': 'public, max-age=31536000, immutable',
          'Vercel-CDN-Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }

    const stream = obj.Body.transformToWebStream();
    return new NextResponse(stream as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': obj.ContentType || 'image/jpeg',
        ...(obj.ContentLength ? { 'Content-Length': String(obj.ContentLength) } : {}),
        'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        'CDN-Cache-Control': 'public, max-age=31536000, immutable',
        'Vercel-CDN-Cache-Control': 'public, max-age=31536000, immutable',
        ...(obj.ETag ? { ETag: obj.ETag } : {}),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error leyendo imagen';
    const isNotFound =
      message.includes('NoSuchKey') || message.includes('NotFound') || message.includes('404');
    return NextResponse.json(
      { ok: false, error: isNotFound ? 'Imagen no encontrada.' : message },
      { status: isNotFound ? 404 : 500 }
    );
  }
}
