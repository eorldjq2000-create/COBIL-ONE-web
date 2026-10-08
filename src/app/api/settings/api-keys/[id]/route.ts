import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { isAllowedOrigin } from '@/lib/security/originGuard';
import { checkRateLimit } from '@/lib/rateLimit';
import { apiError } from '@/lib/apiErrorResponse';
import { isRepresentative, revokeApiKey } from '@/lib/publicApi/apiKeyAdmin';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData || !auth.userData.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401, headers: NO_STORE });
    }
    if (!isRepresentative(auth.userData)) {
      return NextResponse.json({ error: '대표만 접근할 수 있습니다.' }, { status: 403, headers: NO_STORE });
    }

    const origin = req.headers.get('origin');
    if (!isAllowedOrigin(origin)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403, headers: NO_STORE });
    }

    const cc = auth.userData.company_code;
    const rate = await checkRateLimit(`apikeys:${cc}`, 20, 600);
    if (!rate.success) {
      return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers: NO_STORE });
    }

    const resolved = await Promise.resolve(params);
    const id = resolved?.id;
    if (!id || typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
      return NextResponse.json({ error: 'Invalid key ID' }, { status: 400, headers: NO_STORE });
    }

    const db = getAdminDb();
    const res = await revokeApiKey(db, { company_code: cc, operatorUid: auth.uid, keyId: id });
    if (!res.ok) {
      return NextResponse.json({ error: res.error, code: res.error }, { status: res.status, headers: NO_STORE });
    }

    if (res.already_revoked) {
      return NextResponse.json({ ok: true, already_revoked: true }, { status: 200, headers: NO_STORE });
    }

    return NextResponse.json({ ok: true, revoked: true }, { status: 200, headers: NO_STORE });
  } catch (error: unknown) {
    return apiError(error);
  }
}
