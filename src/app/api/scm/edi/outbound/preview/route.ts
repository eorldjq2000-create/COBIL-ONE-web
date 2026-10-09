import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiShip } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { previewAsn } from '@/services/scm/edi/outboundService';

export async function POST(req: NextRequest) {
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

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON', code: 'INVALID_JSON' }, { status: 400 });
    }

    const shipmentId = body?.shipment_id || body?.shipmentId;
    if (!shipmentId || typeof shipmentId !== 'string' || !shipmentId.trim()) {
      return NextResponse.json({ error: 'SHIPMENT_ID_REQUIRED', code: 'SHIPMENT_ID_REQUIRED' }, { status: 400 });
    }

    const result = await previewAsn(db, auth as any, shipmentId.trim(), Date.now());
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
