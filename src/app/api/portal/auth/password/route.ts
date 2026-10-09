import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuth } from 'firebase-admin/auth';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';
import { changePortalPassword } from '@/services/portal/portalPasswordChange';

export const dynamic = 'force-dynamic';

const passwordBodySchema = z
  .object({
    current_password: z.string().min(1),
    new_password: z.string().min(1),
  })
  .strict();

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (Buffer.byteLength(rawBody) > 16 * 1024) {
    return NextResponse.json(
      { error: 'PAYLOAD_TOO_LARGE', code: 'PAYLOAD_TOO_LARGE' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const authRes = await requirePortalUser(req);
  if (!authRes.ok) {
    return portalDenyResponse(authRes);
  }

  let bodyJson: unknown;
  try {
    bodyJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: 'BAD_REQUEST', code: 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const parsed = passwordBodySchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'BAD_REQUEST', code: 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const deviceCookie = req.cookies.get('portal_dc')?.value;
  const adminDb = getAdminDb();
  const adminAuth = getAuth(getAdminApp());

  const result = await changePortalPassword(
    adminDb,
    adminAuth,
    authRes.user,
    parsed.data,
    deviceCookie,
    req,
    Date.now()
  );

  if (!result.ok) {
    const errCode = result.code || 'PASSWORD_CHANGE_FAILED';
    return NextResponse.json(
      { error: errCode, code: errCode },
      { status: result.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const maxAge = Math.max(0, Math.floor(((result.device_expires_at ?? 0) - Date.now()) / 1000));
  const res = NextResponse.json(
    { custom_token: result.custom_token },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  res.headers.set(
    'Set-Cookie',
    `portal_dc=${result.new_device_cookie}; Max-Age=${maxAge}; Path=/api/portal/auth; HttpOnly; Secure; SameSite=Strict`
  );
  return res;
}
