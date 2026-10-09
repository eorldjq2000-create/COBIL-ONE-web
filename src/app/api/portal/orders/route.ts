import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';
import { decodeCursor, encodeCursor } from '@/lib/portal/portalQuery';
import { toPortalOrderSummaryView } from '@/lib/portal/portalOrderView';

export async function GET(req: NextRequest) {
  const auth = await requirePortalUser(req, { allowQuery: ['cursor'] });
  if (!auth.ok) return portalDenyResponse(auth);

  try {
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(auth.user.company_code);
    const ordersCol = companyRef.collection('SalesOrders');

    const searchParams = new URL(req.url).searchParams;
    const cursor = searchParams.get('cursor');

    let startAfterDoc: FirebaseFirestore.DocumentSnapshot | undefined;

    if (cursor) {
      let cursorDocId: string;
      try {
        const payload = decodeCursor(cursor);
        cursorDocId = payload.id;
      } catch {
        return NextResponse.json(
          { error: 'INVALID_CURSOR', code: 'INVALID_CURSOR' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const cursorDoc = await ordersCol.doc(cursorDocId).get();
      if (!cursorDoc.exists || cursorDoc.data()?.client_id !== auth.user.client_id) {
        return NextResponse.json(
          { error: 'INVALID_CURSOR', code: 'INVALID_CURSOR' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      startAfterDoc = cursorDoc;
    }

    let ordersQuery = ordersCol
      .where('client_id', '==', auth.user.client_id)
      .orderBy('created_at', 'desc');

    if (startAfterDoc) {
      ordersQuery = ordersQuery.startAfter(startAfterDoc);
    }

    const snapshot = await ordersQuery.limit(20).get();

    const validDocs = snapshot.docs.filter(
      doc => doc.data().client_id === auth.user.client_id
    );

    const orders = validDocs.map(doc =>
      toPortalOrderSummaryView({ id: doc.id, ...doc.data() })
    );

    let next_cursor: string | undefined;
    if (snapshot.docs.length === 20) {
      const lastDoc = snapshot.docs[snapshot.docs.length - 1];
      if (lastDoc && lastDoc.data()?.client_id === auth.user.client_id) {
        next_cursor = encodeCursor({ id: lastDoc.id });
      }
    }

    return NextResponse.json(
      {
        orders,
        ...(next_cursor ? { next_cursor } : {}),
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
