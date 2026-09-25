import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { RankWeight } from '@/constants/rankWeight';
import { getLeaveBalance } from '@/services/leave/leaveBalance.service';
import { toKstDateString } from '@/lib/kst';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { uid: callerUid, userData } = auth;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const targetUid = searchParams.get('uid') || callerUid;
    const asOf = searchParams.get('asOf') || toKstDateString();

    const adminDb = getAdminDb();

    // 본인이 아닌 타인 조회 시 HR 권한 및 지점 스코프 검증
    if (targetUid !== callerUid) {
      const isMaster = userData.role === 'master';
      const isAdmin = userData.role === 'admin';
      const permissionLevel = userData.permission_level || 10;
      const customPermissions = (userData.custom_permissions || {}) as Record<string, any>;
      const hasHrPermission =
        isMaster ||
        isAdmin ||
        permissionLevel >= 80 ||
        customPermissions.canViewHR === true ||
        customPermissions.canViewAllPayroll === true;

      if (!hasHrPermission) {
        return NextResponse.json({ error: 'HR 관리 권한이 없습니다.' }, { status: 403 });
      }

      const targetDoc = await adminDb.collection('Users').doc(targetUid).get();
      if (!targetDoc.exists) {
        return NextResponse.json({ error: 'Target user not found' }, { status: 404 });
      }

      const targetData = targetDoc.data();
      if (targetData?.company_code !== company_code) {
        return NextResponse.json({ error: '타 회사 직원은 조회할 수 없습니다.' }, { status: 403 });
      }

      const callerRankWeight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
      const isDirectorOrAbove = isMaster || isAdmin || callerRankWeight >= 90;
      if (!isDirectorOrAbove && targetData?.branch !== userData.branch) {
        return NextResponse.json({ error: '다른 지점 직원의 정보를 조회할 수 없습니다.' }, { status: 403 });
      }
    }

    const balance = await getLeaveBalance(company_code, targetUid, asOf, { firestore: adminDb });
    return NextResponse.json(balance);
  } catch (error: any) {
    return apiError(error);
  }
}
