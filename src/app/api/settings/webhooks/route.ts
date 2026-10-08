import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { isAllowedOrigin } from '@/lib/security/originGuard';
import { checkRateLimit } from '@/lib/rateLimit';
import { apiError } from '@/lib/apiErrorResponse';
import {
  isRepresentative,
  validateCreateEndpointBody,
  createEndpoint,
  getWebhookSettings,
} from '@/lib/webhooks/webhookAdmin';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData || !auth.userData.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401, headers: NO_STORE });
    }
    if (!isRepresentative(auth.userData)) {
      return NextResponse.json({ error: '대표만 접근할 수 있습니다.' }, { status: 403, headers: NO_STORE });
    }
    const cc = auth.userData.company_code;
    const rate = await checkRateLimit(`webhook-admin:${cc}`, 30, 600);
    if (!rate.success) {
      return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers: NO_STORE });
    }
    const db = getAdminDb();
    const data = await getWebhookSettings(db, cc);
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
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
    const rate = await checkRateLimit(`webhook-admin:${cc}`, 30, 600);
    if (!rate.success) {
      return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers: NO_STORE });
    }
    const body = await req.json().catch(() => null);
    const validation = validateCreateEndpointBody(body);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400, headers: NO_STORE });
    }
    const db = getAdminDb();
    const res = await createEndpoint(db, {
      company_code: cc,
      operatorUid: auth.uid,
      url: validation.data.url,
      events: validation.data.events,
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, code: res.code, reason: (res as any).reason },
        { status: res.status, headers: NO_STORE }
      );
    }
    return NextResponse.json({ endpoint: res.endpoint, secret: res.secret }, { status: 200, headers: NO_STORE });
  } catch (error: unknown) {
    return apiError(error);
  }
}
