import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { getAdminDb } from '@/lib/firebase-admin';
import { createSubscriptionRefundRequest, listSubscriptionRefundRequests } from '@/services/billing/subscriptionRefundRequest';

const rateLimit = new Map<string, { count: number, resetAt: number }>();
function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const entry = rateLimit.get(uid);
  if (!entry || entry.resetAt < now) {
    rateLimit.set(uid, { count: 1, resetAt: now + 3600 * 1000 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count++;
  return true;
}

export async function POST(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData || !auth.uid) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
  if (!isBillingOwner(auth.uid, auth.userData)) return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });

  if (!checkRateLimit(auth.uid)) return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });

  const idempotencyKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey)) {
    return NextResponse.json({ error: 'INVALID_IDEMPOTENCY_KEY' }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  if (!body.paymentId) return NextResponse.json({ error: 'paymentId is required' }, { status: 400 });

  const db = getAdminDb();
  try {
    const res = await createSubscriptionRefundRequest(db, auth.userData.company_code || auth.uid, auth.uid, body.paymentId);
    return NextResponse.json(res, { status: res.alreadyExists ? 200 : 201 });
  } catch (e: any) {
    if (e.status) return NextResponse.json({ error: e.code, evidence: e.evidence }, { status: e.status });
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData || !auth.uid) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
  if (!isBillingOwner(auth.uid, auth.userData)) return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });

  const db = getAdminDb();
  const list = await listSubscriptionRefundRequests(db, auth.userData.company_code || auth.uid);
  return NextResponse.json({ requests: list });
}
