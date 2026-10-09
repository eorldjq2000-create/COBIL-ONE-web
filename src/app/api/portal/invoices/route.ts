import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalUser, portalDenyResponse } from '@/lib/portal/requirePortalUser';
import { decodeCursor, encodeCursor } from '@/lib/portal/portalQuery';
import { toPortalInvoiceSummaryView } from '@/lib/portal/portalDocViews';

export async function GET(req: NextRequest) {
  const auth = await requirePortalUser(req, { allowQuery: ['cursor'] });
  if (!auth.ok) return portalDenyResponse(auth);

  try {
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(auth.user.company_code);
    const invoicesCol = companyRef.collection('TaxInvoices');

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

      const cursorDoc = await invoicesCol.doc(cursorDocId).get();
      const cursorData = cursorDoc.data();
      if (!cursorDoc.exists || cursorData?.client_id !== auth.user.client_id || cursorData?.type !== '매출') {
        return NextResponse.json(
          { error: 'INVALID_CURSOR', code: 'INVALID_CURSOR' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      startAfterDoc = cursorDoc;
    }

    let invoicesQuery = invoicesCol
      .where('client_id', '==', auth.user.client_id)
      .where('type', '==', '매출')
      .orderBy('created_at', 'desc');

    if (startAfterDoc) {
      invoicesQuery = invoicesQuery.startAfter(startAfterDoc);
    }

    const snapshot = await invoicesQuery.limit(20).get();

    const validDocs = snapshot.docs.filter(
      doc => doc.data()?.client_id === auth.user.client_id && doc.data()?.type === '매출'
    );

    const invoices = validDocs.map(doc =>
      toPortalInvoiceSummaryView({ id: doc.id, ...doc.data() })
    );

    let next_cursor: string | undefined;
    if (snapshot.docs.length === 20) {
      const lastDoc = snapshot.docs[snapshot.docs.length - 1];
      if (lastDoc && lastDoc.data()?.client_id === auth.user.client_id && lastDoc.data()?.type === '매출') {
        next_cursor = encodeCursor({ id: lastDoc.id });
      }
    }

    return NextResponse.json(
      {
        invoices,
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
