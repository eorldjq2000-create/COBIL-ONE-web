import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { validateUpdatePartnerInput, PartnerInputError } from '@/services/scm/edi/partnerInput';
import { getPartner, updatePartner, archivePartner, EdiServiceError } from '@/services/scm/edi/partnerService';
import { PartnerStatusTransitionError } from '@/lib/scm/edi/partnerStatus';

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

export async function GET(req: NextRequest, { params }: { params: { id: string } | Promise<{ id: string }> }) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (auth.userData.role === 'viewer') {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id } = await Promise.resolve(params);
    const db = getAdminDb();
    const result = await getPartner(db, auth as any, id);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } | Promise<{ id: string }> }) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (auth.userData.role === 'viewer') {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id } = await Promise.resolve(params);
    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;

    const validated = validateUpdatePartnerInput(parsed.body);
    const db = getAdminDb();
    const result = await updatePartner(db, auth as any, id, validated, Date.now());
    return NextResponse.json(result, { status: 200 });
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

export async function DELETE(req: NextRequest, { params }: { params: { id: string } | Promise<{ id: string }> }) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (auth.userData.role === 'viewer') {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id } = await Promise.resolve(params);
    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;

    const body = parsed.body;
    if (!body || typeof body.rev !== 'number' || !Number.isInteger(body.rev) || body.rev < 1) {
      return NextResponse.json({ error: 'INVALID_INPUT', field: 'rev' }, { status: 400 });
    }

    const db = getAdminDb();
    const result = await archivePartner(db, auth as any, id, body.rev, Date.now());
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
