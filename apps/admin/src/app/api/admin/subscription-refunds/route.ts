import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { listSubscriptionRefundRequests, approveSubscriptionRefund, rejectSubscriptionRefund } from '@/lib/billing/subscriptionRefund';

export async function GET(req: NextRequest) {
  const session = await verifyAdmin(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'master') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const list = await listSubscriptionRefundRequests();
    return NextResponse.json({ data: list });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await verifyAdmin(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (session.role !== 'master') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  let body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { requestId, action, reason } = body;
  if (!requestId || !action) {
    return NextResponse.json({ error: 'requestId and action are required' }, { status: 400 });
  }

  try {
    if (action === 'approve') {
      const res = await approveSubscriptionRefund(session, requestId);
      return NextResponse.json(res, { status: res.status });
    } else if (action === 'reject') {
      const res = await rejectSubscriptionRefund(session, requestId, reason);
      return NextResponse.json(res, { status: res.status });
    } else {
      return NextResponse.json({ error: 'Invalid action. Use "approve" or "reject".' }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal error' }, { status: 500 });
  }
}
