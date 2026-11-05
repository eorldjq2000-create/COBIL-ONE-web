import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { getTicketStats } from '@/services/helpdesk';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { isCompanyWide, allowedBranchUids } from '@/lib/branch/branchScope';
import { isHelpdeskOperator } from '@/lib/helpdesk/access';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const switchOn = await readBranchSwitch(adminDb, company_code);
    const { searchParams } = request.nextUrl;
    const requestedBranch = searchParams.get('branch_uid');
    const user = authResult.userData as any;
    const isWide = isCompanyWide(user) || isHelpdeskOperator(user);

    if (switchOn && !isWide) {
      const allowed = allowedBranchUids(user);
      if (requestedBranch && !allowed.includes(requestedBranch)) {
        return NextResponse.json(
          { error: '해당 지점의 통계를 조회할 권한이 없습니다.' },
          { status: 403 }
        );
      }
    }

    const userBranch = typeof authResult.userData.branch_uid === 'string'
      ? authResult.userData.branch_uid
      : undefined;
    const branch_uid = isWide
      ? (requestedBranch || userBranch)
      : (requestedBranch || userBranch);

    const stats = await getTicketStats(adminDb, company_code, branch_uid);

    return NextResponse.json({ success: true, stats });
  } catch (error: any) {
    return apiError(error);
  }
}
