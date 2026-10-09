import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiConfirm, canEdiShip, canEdiSettings } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { downloadRaw, deleteRaw } from '@/services/scm/edi/ediRawService';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      const code = auth.error || 'UNAUTHORIZED';
      return NextResponse.json({ error: code, code }, { status: auth.status || 401 });
    }

    const db = getAdminDb();
    const [canW, canX] = await Promise.all([
      canEdiConfirm(auth as any, db),
      canEdiShip(auth as any, db),
    ]);
    if (!canW && !canX) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN', code: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id } = await Promise.resolve(params);
    const result = await downloadRaw(db, auth as any, id);
    return new Response(result.text, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="${result.filename}"`,
      },
    });
  } catch (err: any) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, code: err.code, ...(err.details || {}) }, { status: err.status });
    }
    const code = typeof err?.code === 'string' ? err.code : 'INTERNAL_ERROR';
    const status = typeof err?.status === 'number' ? err.status : 500;
    return NextResponse.json({ error: code, code }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      const code = auth.error || 'UNAUTHORIZED';
      return NextResponse.json({ error: code, code }, { status: auth.status || 401 });
    }

    if (!canEdiSettings(auth.userData)) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN', code: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON', code: 'INVALID_JSON' }, { status: 400 });
    }

    const reason = body?.reason;
    if (!reason || typeof reason !== 'string' || reason.trim().length === 0 || reason.length > 200) {
      return NextResponse.json({ error: 'INVALID_REASON', code: 'INVALID_REASON' }, { status: 400 });
    }

    const db = getAdminDb();
    const { id } = await Promise.resolve(params);
    const result = await deleteRaw(db, auth as any, id, reason.trim(), Date.now());
    return NextResponse.json(result, { status: 200 });
  } catch (err: any) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, code: err.code, ...(err.details || {}) }, { status: err.status });
    }
    const code = typeof err?.code === 'string' ? err.code : 'INTERNAL_ERROR';
    const status = typeof err?.status === 'number' ? err.status : 500;
    return NextResponse.json({ error: code, code }, { status });
  }
}
