import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';
import { validatePortalPathId } from '@/lib/portal/portalQuery';
import { toPortalOrderDetailView } from '@/lib/portal/portalOrderView';

function denyForbidden(): NextResponse {
  return NextResponse.json(
    { error: 'PORTAL_FORBIDDEN', code: 'PORTAL_FORBIDDEN' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  const auth = await requirePortalUser(req, { allowQuery: [] });
  if (!auth.ok) return portalDenyResponse(auth);

  const resolvedParams = await context.params;
  const id = resolvedParams?.id;

  if (!validatePortalPathId(id)) {
    return denyForbidden();
  }

  try {
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(auth.user.company_code);
    const orderDoc = await companyRef.collection('SalesOrders').doc(id).get();

    if (!orderDoc.exists) {
      return denyForbidden();
    }

    const orderData = orderDoc.data() || {};
    if (orderData.client_id !== auth.user.client_id) {
      return denyForbidden();
    }

    let subItems: Array<Record<string, unknown>> = [];
    if (!Array.isArray(orderData.items) || orderData.items.length === 0) {
      const subItemsSnap = await orderDoc.ref.collection('Items').get();
      subItems = subItemsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    }

    const shipmentsSnap = await companyRef
      .collection('Shipments')
      .where('sales_order_id', '==', id)
      .where('client_id', '==', auth.user.client_id)
      .get();

    const validShipments = shipmentsSnap.docs
      .filter(doc => doc.data().client_id === auth.user.client_id)
      .map(doc => ({ id: doc.id, ...doc.data() }));

    const orderView = toPortalOrderDetailView(
      { id: orderDoc.id, ...orderData },
      subItems,
      validShipments
    );

    return NextResponse.json(orderView, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
