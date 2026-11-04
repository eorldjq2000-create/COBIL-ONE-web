import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { getTicketStats } from '@/services/service/ticketService';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const searchParams = request.nextUrl.searchParams;
    const userBranch = typeof authResult.userData.branch_uid === 'string' ? authResult.userData.branch_uid : undefined;
    const branchUidParam = searchParams.get('branch_uid') || userBranch;

    const adminDb = getAdminDb();
    const stats = await getTicketStats(adminDb, company_code, {
      branch_uid: branchUidParam,
    });

    return NextResponse.json({ success: true, stats });
  } catch (error: any) {
    return apiError(error);
  }
}
