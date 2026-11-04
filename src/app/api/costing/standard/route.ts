import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { listStandardCosts } from '@/services/costing/standardCostService';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const db = getAdminDb();
    const items = await listStandardCosts(db, auth.userData.company_code);
    return NextResponse.json({ success: true, items });
  } catch (error: unknown) {
    return apiError(error);
  }
}
