import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { putItemMapLine, deleteItemMapLine } from '@/services/scm/edi/itemMapService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

async function parseJsonBody(req: NextRequest): Promise<{ ok: true; body: any } | { ok: false; response: NextResponse }> {
  const raw = await req.text();
  if (Buffer.byteLength(raw, 'utf8') > 16384) {
    return { ok: false, response: NextResponse.json({ error: 'PAYLOAD_TOO_LARGE' }, { status: 413 }) };
  }
  try {
    return { ok: true, body: JSON.parse(raw) };
  } catch {
    return { ok: false, response: NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 }) };
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string; sku: string } | Promise<{ id: string; sku: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (auth.userData.role === 'viewer') {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id, sku } = await Promise.resolve(params);
    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;

    const db = getAdminDb();
    const result = await putItemMapLine(db, auth as any, id, sku, parsed.body, Date.now());
    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string; sku: string } | Promise<{ id: string; sku: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (auth.userData.role === 'viewer') {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id, sku } = await Promise.resolve(params);
    const db = getAdminDb();
    const result = await deleteItemMapLine(db, auth as any, id, sku, Date.now());
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
