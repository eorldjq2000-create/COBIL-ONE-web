import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { validateIdempotencyKey } from '@/lib/qms/inspectionService';
import { canEdiConfirm } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { confirmInbound850 } from '@/services/scm/edi/inboundConfirm';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      const code = auth.error || 'UNAUTHORIZED';
      return NextResponse.json({ error: code, code }, { status: auth.status || 401 });
    }

    const idemKey = req.headers.get('Idempotency-Key') || req.headers.get('idempotency-key') || '';
    if (!idemKey.trim()) {
      return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REQUIRED', code: 'IDEMPOTENCY_KEY_REQUIRED' }, { status: 400 });
    }
    if (!validateIdempotencyKey(idemKey)) {
      return NextResponse.json({ error: 'INVALID_IDEMPOTENCY_KEY', code: 'INVALID_IDEMPOTENCY_KEY' }, { status: 400 });
    }

    const db = getAdminDb();
    if (!(await canEdiConfirm(auth as any, db))) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN', code: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id } = await Promise.resolve(params);
    const result = await confirmInbound850(db, auth as any, id, Date.now());
    return NextResponse.json(result, { status: 200 });
  } catch (err: any) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, code: err.code, ...(err.details || {}) }, { status: err.status });
    }
    const code = typeof err?.code === 'string' ? err.code : 'INTERNAL_ERROR';
    const status = typeof err?.status === 'number'
      ? err.status
      : (code === 'CLIENT_NOT_FOUND' ? 404 : (code === 'CREDIT_LIMIT_EXCEEDED' ? 409 : 500));
    return NextResponse.json({ error: code, code }, { status });
  }
}
