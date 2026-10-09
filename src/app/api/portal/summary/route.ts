import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';
import { ledgerBalance, ReceivableRecord } from '@/lib/sales/receivableLedger';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';

const IN_PROGRESS_STATUSES = [
  'PENDING_PRICE_APPROVAL',
  'PENDING',
  'APPROVED',
  'PARTIAL_SHIPPED',
];

const VALID_RECEIVABLE_TYPES = new Set(['SALE', 'COLLECTION', 'RETURN']);

export async function GET(req: NextRequest) {
  const auth = await requirePortalUser(req, { allowQuery: [] });
  if (!auth.ok) return portalDenyResponse(auth);

  try {
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(auth.user.company_code);

    const ordersSnap = await companyRef
      .collection('SalesOrders')
      .where('client_id', '==', auth.user.client_id)
      .where('status', 'in', IN_PROGRESS_STATUSES)
      .get();

    const in_progress_orders = ordersSnap.docs.filter(
      doc => doc.data().client_id === auth.user.client_id
    ).length;

    const todayKst = toKstDateString();
    const monthStart = `${todayKst.slice(0, 7)}-01`;

    const shipmentsSnap = await companyRef
      .collection('Shipments')
      .where('client_id', '==', auth.user.client_id)
      .where('created_at', '>=', monthStart)
      .get();

    const shipments_this_month = shipmentsSnap.docs.filter(
      doc => doc.data().client_id === auth.user.client_id
    ).length;

    const receivablesSnap = await companyRef
      .collection('clientReceivables')
      .where('client_id', '==', auth.user.client_id)
      .get();

    const validReceivableDocs: ReceivableRecord[] = receivablesSnap.docs
      .map(doc => ({ id: doc.id, ...(doc.data() as ReceivableRecord) }))
      .filter(
        item =>
          item.client_id === auth.user.client_id &&
          typeof item.type === 'string' &&
          VALID_RECEIVABLE_TYPES.has(item.type)
      );

    const receivable_balance = ledgerBalance(validReceivableDocs, auth.user.client_id);
    const as_of = toKstDateTimeString();

    return NextResponse.json(
      {
        in_progress_orders,
        shipments_this_month,
        receivable_balance,
        as_of,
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
