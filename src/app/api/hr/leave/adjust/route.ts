import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { RankWeight } from '@/constants/rankWeight';
import { LeaveAdjustSchema } from '@/validators/leave.schema';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { FieldValue } from 'firebase-admin/firestore';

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

    const adminDb = getAdminDb();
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

    const adjDoc = {
      uid: targetUid,
      bucket,
      hours,
      effective_date,
      reason,
      created_by: callerUid,
      created_at: FieldValue.serverTimestamp(),
    };

    const docRef = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('LeaveAdjustments')
      .add(adjDoc);

    try {
      await logWORMEvent({
        company_code,
        operator_uid: callerUid,
        actionType: 'CREATE',
        targetModule: 'LeaveAdjustments',
        targetId: docRef.id,
        reason: `연차 조정: ${reason}`,
        changesAfter: {
          targetUid,
          bucket,
          hours,
          effective_date,
          reason,
        },
      });
    } catch (e) {
      console.error('[WORM] LeaveAdjustments log failed:', e);
    }

    return NextResponse.json({ success: true, id: docRef.id }, { status: 201 });
  } catch (error: any) {
    return apiError(error);
  }
}
