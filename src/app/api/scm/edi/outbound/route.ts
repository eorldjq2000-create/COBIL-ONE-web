import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { validateIdempotencyKey } from '@/lib/qms/inspectionService';
import { canEdiShip } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { generateAsn } from '@/services/scm/edi/outboundService';
import { resolveRawRetentionDays } from '@/lib/scm/edi/ediRetention';

export async function POST(req: NextRequest) {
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
    const planHash = body?.plan_hash || body?.planHash;
    if (!shipmentId || typeof shipmentId !== 'string' || !shipmentId.trim()) {
      return NextResponse.json({ error: 'SHIPMENT_ID_REQUIRED', code: 'SHIPMENT_ID_REQUIRED' }, { status: 400 });
    }
    if (!planHash || typeof planHash !== 'string' || !planHash.trim()) {
      return NextResponse.json({ error: 'PLAN_HASH_REQUIRED', code: 'PLAN_HASH_REQUIRED' }, { status: 400 });
    }

    const retentionDays = resolveRawRetentionDays(process.env.EDI_RAW_RETENTION_DAYS);
    const result = await generateAsn(
      db,
      auth as any,
      { shipmentId: shipmentId.trim(), plan_hash: planHash.trim() },
      idemKey.trim(),
      Date.now(),
      retentionDays
    );

    return NextResponse.json(result, { status: 201 });
  } catch (err: any) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, code: err.code, ...(err.details || {}) }, { status: err.status });
    }
    const code = typeof err?.code === 'string' ? err.code : 'INTERNAL_ERROR';
    const status = typeof err?.status === 'number' ? err.status : 500;
    return NextResponse.json({ error: code, code }, { status });
  }
}
