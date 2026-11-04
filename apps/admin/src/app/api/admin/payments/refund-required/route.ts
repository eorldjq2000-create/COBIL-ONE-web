import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';
import {
  REFUND_REQUIRED_STATUSES,
  RefundRequiredPaymentItem,
} from '@/lib/billing/refundRequiredStatuses';

function getMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if ('toDate' in val && typeof (val as { toDate: unknown }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().getTime();
    }
    if (val instanceof Date) {
      return val.getTime();
    }
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const t = new Date(val).getTime();
    return isNaN(t) ? 0 : t;
  }
  return 0;
}

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'object' && val !== null) {
    if ('toDate' in val && typeof (val as { toDate: unknown }).toDate === 'function') {
      const d = (val as { toDate: () => Date }).toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? d.toISOString() : null;
    }
    if (val instanceof Date) {
      return !isNaN(val.getTime()) ? val.toISOString() : null;
    }
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return !isNaN(d.getTime()) ? d.toISOString() : null;
  }
  return null;
}

export async function GET(request: NextRequest) {
  const authResult = await verifyAdmin(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  try {
    const snapshot = await adminDb
      .collection('PendingPayments')
      .where('status', 'in', REFUND_REQUIRED_STATUSES as unknown as string[])
      .limit(200)
      .get();

    const sortedDocs = [...snapshot.docs].sort((a, b) => {
      const bTime = getMillis(b.data()?.updated_at);
      const aTime = getMillis(a.data()?.updated_at);
      return bTime - aTime;
    });

    const items: RefundRequiredPaymentItem[] = sortedDocs.map((doc) => {
      const data = doc.data() || {};
      return {
        paymentId: doc.id,
        company_code: typeof data.company_code === 'string' ? data.company_code : null,
        uid: typeof data.uid === 'string' ? data.uid : null,
        amount: typeof data.amount === 'number' ? data.amount : null,
        status: typeof data.status === 'string' ? data.status : null,
        error: typeof data.error === 'string' ? data.error : null,
        created_at: toIsoString(data.created_at),
        updated_at: toIsoString(data.updated_at),
      };
    });

    return NextResponse.json({ items });
  } catch (error: unknown) {
    console.error('Error fetching refund-required payments:', error);
    return NextResponse.json(
      { error: 'Failed to fetch refund-required payments' },
      { status: 500 }
    );
  }
}
