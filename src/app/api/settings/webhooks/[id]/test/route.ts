import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { isAllowedOrigin } from '@/lib/security/originGuard';
import { checkRateLimit } from '@/lib/rateLimit';
import { apiError } from '@/lib/apiErrorResponse';
import { isRepresentative, validateEndpointId } from '@/lib/webhooks/webhookAdmin';
import { testWebhookEndpoint } from '@/lib/webhooks/webhookResend';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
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
    const rate = await checkRateLimit(`webhook-test:${cc}`, 10, 600);
    if (!rate.success) {
      return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers: NO_STORE });
    }
    const resolved = await Promise.resolve(params);
    const id = resolved?.id;
    if (!validateEndpointId(id)) {
      return NextResponse.json({ error: 'Invalid endpoint ID' }, { status: 400, headers: NO_STORE });
    }

    const rawText = await req.text();
    if (rawText.trim().length > 0) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400, headers: NO_STORE });
      }
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || Object.keys(parsed).length > 0) {
        return NextResponse.json({ error: '알 수 없는 속성이 포함되어 있습니다.' }, { status: 400, headers: NO_STORE });
      }
    }

    const db = getAdminDb();
    const res = await testWebhookEndpoint(db, { company_code: cc, epId: id });
    if (!res.ok && res.status !== 200) {
      return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE });
    }
    return NextResponse.json(
      { ok: res.ok, status_code: res.status_code, error: res.error },
      { status: 200, headers: NO_STORE }
    );
  } catch (error: unknown) {
    return apiError(error);
  }
}
