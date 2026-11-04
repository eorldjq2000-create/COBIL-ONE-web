import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import {
  companyCodeOf,
  toSetupFeeRow,
  isFeeState,
  SetupFeeRow,
} from '@/lib/ediSetupFeePolicy';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    if (!adminSession.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required.', 403);
    }

    const { searchParams } = new URL(req.url);
    const view = searchParams.get('view') || 'queue';
    if (view !== 'queue' && view !== 'anomaly' && view !== 'all') {
      return createErrorResponse('INVALID_VIEW: view must be queue, anomaly, or all.', 400);
    }

    const queueQuery = adminDb
      .collectionGroup('EdiPartners')
      .where('setup_fee.state', 'in', ['UNBILLED', 'BILLED'])
      .where('status', 'in', ['SETUP', 'TEST'])
      .limit(200);

    const anomalyQuery = adminDb
      .collectionGroup('EdiPartners')
      .where('status', '==', 'LIVE')
      .where('setup_fee.state', 'in', ['UNBILLED', 'BILLED'])
      .limit(200);

    const [queueSnap, anomalySnap] = await Promise.all([
      queueQuery.get(),
      anomalyQuery.get(),
    ]);

    const filterDocs = (snap: FirebaseFirestore.QuerySnapshot) =>
      snap.docs.filter((d) => {
        const data = d.data();
        return companyCodeOf(d.ref) !== null && data?.archived_at == null && isFeeState(data?.setup_fee?.state);
      });

    const queueDocs = filterDocs(queueSnap);
    const anomalyDocs = filterDocs(anomalySnap);

    const counts = {
      queue: queueDocs.length,
      anomaly: anomalyDocs.length,
    };

    let targetDocs: FirebaseFirestore.QueryDocumentSnapshot[];
    let targetSnap: FirebaseFirestore.QuerySnapshot;

    if (view === 'queue') {
      targetDocs = queueDocs;
      targetSnap = queueSnap;
    } else if (view === 'anomaly') {
      targetDocs = anomalyDocs;
      targetSnap = anomalySnap;
    } else {
      const allQuery = adminDb.collectionGroup('EdiPartners').limit(500);
      const allSnap = await allQuery.get();
      targetSnap = allSnap;
      targetDocs = filterDocs(allSnap);
    }

    const limit = view === 'all' ? 500 : 200;
    const truncated = targetSnap.docs.length === limit;

    const companyCodes = Array.from(
      new Set(targetDocs.map((d) => companyCodeOf(d.ref) as string))
    );

    const companySnaps = await Promise.all(
      companyCodes.map((cc) => adminDb.collection('Companies').doc(cc).get())
    );

    const companyNames: Record<string, string> = {};
    for (let i = 0; i < companyCodes.length; i++) {
      const snap = companySnaps[i];
      if (snap && snap.exists) {
        const cData = snap.data();
        companyNames[companyCodes[i]] = typeof cData?.company_name === 'string' ? cData.company_name : '';
      } else {
        companyNames[companyCodes[i]] = '';
      }
    }

    const rows: SetupFeeRow[] = [];
    for (const doc of targetDocs) {
      const cc = companyCodeOf(doc.ref)!;
      const cName = companyNames[cc] || '';
      const row = toSetupFeeRow(cc, cName, doc.id, doc.data());
      if (row) rows.push(row);
    }

    if (view === 'all') {
      rows.sort((a, b) => {
        const atA = a.setup_fee.changed_at ?? 0;
        const atB = b.setup_fee.changed_at ?? 0;
        if (atA !== atB) return atB - atA;
        if (a.company_code !== b.company_code) return a.company_code.localeCompare(b.company_code);
        return a.partner_id.localeCompare(b.partner_id);
      });
    } else {
      rows.sort((a, b) => {
        const atA = a.setup_fee.changed_at ?? 0;
        const atB = b.setup_fee.changed_at ?? 0;
        if (atA !== atB) return atA - atB;
        if (a.company_code !== b.company_code) return a.company_code.localeCompare(b.company_code);
        return a.partner_id.localeCompare(b.partner_id);
      });
    }

    return NextResponse.json({
      success: true,
      view,
      rows,
      counts,
      truncated,
    });
  } catch (error: any) {
    const msg = error?.message || 'INTERNAL_ERROR';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }
}
