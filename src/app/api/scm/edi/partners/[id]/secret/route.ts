import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiSettings } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { putSecret, deleteSecret } from '@/services/scm/edi/partnerSecretService';

const secretPutSchema = z.object({
  kind: z.enum(['password', 'private_key']),
  value: z.string(),
}).strict();

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (!canEdiSettings(auth.userData)) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > 16384) {
      return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
    }

    let bodyJson: unknown;
    try {
      bodyJson = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
    }

    const parsed = secretPutSchema.safeParse(bodyJson);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_SECRET' }, { status: 400 });
    }

    const { id } = await Promise.resolve(params);
    const db = getAdminDb();
    const secretKeyB64 = process.env.EDI_SECRET_KEY;
    const result = await putSecret(db, auth as any, id, parsed.data, {
      secretKeyB64,
      nowMs: Date.now(),
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (!canEdiSettings(auth.userData)) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { id } = await Promise.resolve(params);
    const db = getAdminDb();
    const result = await deleteSecret(db, auth as any, id, Date.now());

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
