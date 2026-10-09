import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiSettings, canEdiView } from '@/services/scm/edi/ediPermissions';
import { validateCreatePartnerInput, PartnerInputError } from '@/services/scm/edi/partnerInput';
import { createPartner, listPartners, EdiServiceError } from '@/services/scm/edi/partnerService';
import { PartnerStatusTransitionError } from '@/lib/scm/edi/partnerStatus';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (!canEdiSettings(auth.userData)) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const idemKey = req.headers.get('Idempotency-Key') || req.headers.get('idempotency-key') || '';
    if (!idemKey.trim()) {
      return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, { status: 400 });
    }

    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > 16384) {
      return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
    }

    const validated = validateCreatePartnerInput(body);
    const db = getAdminDb();
    const result = await createPartner(db, auth as any, validated, idemKey, Date.now());
    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    if (err instanceof PartnerInputError) {
      return NextResponse.json({ error: err.code, field: err.field }, { status: 400 });
    }
    if (err instanceof PartnerStatusTransitionError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: 409 });
    }
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const db = getAdminDb();
    if (!(await canEdiView(auth as any, db))) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const result = await listPartners(db, auth as any);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
