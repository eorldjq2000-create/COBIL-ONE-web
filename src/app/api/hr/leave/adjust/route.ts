import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { RankWeight } from '@/constants/rankWeight';
import { LeaveAdjustSchema } from '@/validators/leave.schema';
import { leaveMovedResponse } from '@/lib/hr/leaveMoved';
import { canManageHrServer } from '@/utils/permissions/serverPermissions';

export async function POST(request: NextRequest) {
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

    const adminDb = getAdminDb();
    const isMaster = userData.role === 'master';
    const isAdmin = userData.role === 'admin';
    const hasHrPermission = canManageHrServer(userData);

    if (!hasHrPermission) {
      return NextResponse.json({ error: 'HR 관리 권한이 없습니다.' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = LeaveAdjustSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || '잘못된 입력입니다.' }, { status: 400 });
    }

    const { uid: targetUid, bucket, hours, effective_date, reason } = parsed.data;

    // 본인 대상 조정 금지 (master 제외)
    if (targetUid === callerUid && !isMaster) {
      return NextResponse.json({ error: '본인에 대한 연차 조정은 등록할 수 없습니다.' }, { status: 403 });
    }

    const targetDoc = await adminDb.collection('Users').doc(targetUid).get();
    if (!targetDoc.exists) {
      return NextResponse.json({ error: 'Target user not found' }, { status: 404 });
    }

    const targetData = targetDoc.data();
    if (targetData?.company_code !== company_code) {
      return NextResponse.json({ error: '타 회사 직원은 조정할 수 없습니다.' }, { status: 403 });
    }

    // 지점 범위 검증: 이사/대표/master가 아닌 경우 본인 지점만 가능
    const callerRankWeight = RankWeight[userData.rank as keyof typeof RankWeight] ?? 0;
    const isDirectorOrAbove = isMaster || isAdmin || callerRankWeight >= 90;
    if (!isDirectorOrAbove && targetData?.branch !== userData.branch) {
      return NextResponse.json({ error: '다른 지점 직원의 연차를 조정할 수 없습니다.' }, { status: 403 });
    }

    // 권한·대상 검사는 그대로 두고 저장만 막는다. 조정은 PG /api/v2/hr/leave-adjustments 에서 한다(PGR166)
    return leaveMovedResponse('/api/v2/hr/leave-adjustments');
  } catch (error: any) {
    return apiError(error);
  }
}
