import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiShip } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { markPortalDone } from '@/services/scm/edi/outboundPortal';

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

    const db = getAdminDb();
    if (!(await canEdiShip(auth as any, db))) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN', code: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id } = await Promise.resolve(params);
    const result = await markPortalDone(db, auth as any, id);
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
