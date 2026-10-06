import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    if (!isBillingOwner(uid, userData)) {
      return NextResponse.json({ error: 'FORBIDDEN', message: '조회 권한이 없습니다.' }, { status: 403 });
    }

    const company_code = userData.company_code || uid;
    const db = getAdminDb();
    const snap = await db.collection('Companies').doc(company_code).collection('PriceNotices').get();

    const notices = snap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, notices });
  } catch (error: any) {
    return apiError(error);
  }
}
