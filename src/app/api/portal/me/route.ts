import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;

const patchMeSchema = z
  .object({
    name: z
      .string()
      .transform(s => s.trim())
      .refine(s => s.length >= 1 && s.length <= 40, {
        message: 'Name must be between 1 and 40 characters',
      })
      .refine(s => !CONTROL_CHARS_REGEX.test(s), {
        message: 'Name cannot contain control characters',
      }),
  })
  .strict();

export async function GET(req: NextRequest) {
  const auth = await requirePortalUser(req, { allowQuery: [] });
  if (!auth.ok) return portalDenyResponse(auth);

  try {
    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection('PortalUsers').doc(auth.user.uid).get();
    const userData = userDoc.data() || {};

    return NextResponse.json(
      {
        name: userData.name || '',
        email: userData.email || '',
        client_name: auth.user.client_name,
        seller: {
          name: auth.user.seller.name,
          ...(auth.user.seller.logo ? { logo_data_url: auth.user.seller.logo } : {}),
        },
        settings: auth.user.settings,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePortalUser(req, { allowQuery: [] });
  if (!auth.ok) return portalDenyResponse(auth);

  let rawText = '';
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json(
      { error: 'BAD_REQUEST', code: 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > 16384) {
    return NextResponse.json(
      { error: 'PAYLOAD_TOO_LARGE', code: 'PAYLOAD_TOO_LARGE' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: 'INVALID_JSON', code: 'INVALID_JSON' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: 'INVALID_PAYLOAD', code: 'INVALID_PAYLOAD' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const parsed = patchMeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_PAYLOAD', code: 'INVALID_PAYLOAD' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const adminDb = getAdminDb();
    await adminDb.collection('PortalUsers').doc(auth.user.uid).update({
      name: parsed.data.name,
    });

    return NextResponse.json(
      { ok: true, name: parsed.data.name },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
