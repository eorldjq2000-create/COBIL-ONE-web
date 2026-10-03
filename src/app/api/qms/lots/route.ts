export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'view');
    if (d) return d;

    const { searchParams } = new URL(req.url);
    const lotNumber = searchParams.get('lot_number');
    const qualityStatus = searchParams.get('quality_status');
    const skuCode = searchParams.get('sku_code');
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 200)));

    const adminDb = getAdminDb();
    const lotsColl = adminDb.collection('Companies').doc(company_code).collection('InventoryLots');

    let query: FirebaseFirestore.Query = lotsColl;
    if (lotNumber) {
      query = lotsColl.where('lot_number', '==', lotNumber).limit(limit);
    } else if (qualityStatus) {
      query = lotsColl.where('quality_status', '==', qualityStatus).limit(limit);
    } else if (skuCode) {
      query = lotsColl.where('sku_code', '==', skuCode).limit(limit);
    } else {
      query = lotsColl.limit(limit);
    }

    const snap = await query.get();
    let items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    if (qualityStatus && !query.isEqual(lotsColl.where('quality_status', '==', qualityStatus).limit(limit))) {
      items = items.filter((it: Record<string, unknown>) => it.quality_status === qualityStatus);
    }
    if (skuCode && !query.isEqual(lotsColl.where('sku_code', '==', skuCode).limit(limit))) {
      items = items.filter((it: Record<string, unknown>) => it.sku_code === skuCode);
    }

    return NextResponse.json({ success: true, items });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
