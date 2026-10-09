import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { driverClientIp } from '@/lib/dispatch/driverClientIp';
import { portalLogin, PortalLoginError } from '@/services/portal/portalLogin';

const loginSchema = z.object({
  email: z.string(),
  password: z.string(),
}).strict();

const MAX_BODY_BYTES = 16384;

export async function POST(req: NextRequest): Promise<NextResponse> {
  const clHeader = req.headers.get('content-length');
  if (clHeader && parseInt(clHeader, 10) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE', code: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
  }

  let text: string;
  try {
    text = await req.text();
  } catch {
    return NextResponse.json({ error: 'BAD_REQUEST', code: 'BAD_REQUEST' }, { status: 400 });
  }

  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE', code: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON', code: 'INVALID_JSON' }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(rawJson);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', code: 'INVALID_INPUT' }, { status: 400 });
  }

  const clientIp = driverClientIp(req.headers);
  const cookieDeviceToken = req.cookies.get('portal_dc')?.value || null;

  try {
    const db = getAdminDb();
    const adminAuth = getAuth(getAdminApp());
    const result = await portalLogin(db, adminAuth, {
      body: parsed.data,
      cookieDeviceToken,
      clientIp,
      req,
      nowMs: Date.now(),
    });

    const res = NextResponse.json({
      custom_token: result.custom_token,
      status: result.status,
    });

    if (result.status === 'ACTIVE' && result.deviceCookie) {
      res.cookies.set('portal_dc', result.deviceCookie.value, {
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/api/portal/auth',
        maxAge: result.deviceCookie.maxAgeSec,
      });
    }

    return res;
  } catch (failure: unknown) {
    if (failure instanceof PortalLoginError) {
      const headers: Record<string, string> = {};
      if (failure.retryAfterSec !== undefined) {
        headers['Retry-After'] = String(failure.retryAfterSec);
      }
      return NextResponse.json(
        {
          error: failure.code,
          code: failure.code,
          message: failure.message,
        },
        { status: failure.status, headers }
      );
    }

    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500 }
    );
  }
}
