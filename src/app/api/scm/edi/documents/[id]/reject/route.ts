import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiConfirm } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { rejectDocument } from '@/services/scm/edi/ediDocumentService';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const db = getAdminDb();
    if (!(await canEdiConfirm(auth as any, db))) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
    }

    const reason = typeof body.reason === 'string' ? body.reason : '';
    if (!reason.trim() || reason.trim().length > 200) {
      return NextResponse.json({ error: 'INVALID_REASON' }, { status: 400 });
    }

    const { id } = await Promise.resolve(params);
    const result = await rejectDocument(db, auth as any, id, reason, Date.now());
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
