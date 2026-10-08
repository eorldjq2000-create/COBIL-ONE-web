import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight, RankType } from '@/constants/rankWeight';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { resolveBranchRef } from '@/lib/branch/branchMaster';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { emitInsuranceEvent } from '@/services/hr/insurance/emitInsuranceEvent';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const body = await req.json();
    const { targetUid } = body;

    if (!targetUid) {
      return NextResponse.json({ error: '대상 직원 식별자가 필요합니다.' }, { status: 400 });
    }

    if (targetUid === auth.uid) {
      return NextResponse.json({ error: '본인은 승인할 수 없습니다.' }, { status: 403 });
    }

    // 1. 요청자(나)의 정보
    const myData = auth.userData;
    const myRole = myData.role;
    const myRank = (typeof myData.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, myData.rank))
      ? (myData.rank as RankType)
      : (myRole === 'master' ? '대표' : '사원');
    const myWeight = RankWeight[myRank] || RankWeight['사원'];
    const myCompanyCode = myData.company_code;

    // 2. 권한 검증 (대표이거나 부장급 이상이어야 함)
    const hasAuthority = myRole === 'master' || myWeight >= RankWeight['부장'];
    if (!hasAuthority || !myCompanyCode) {
      return NextResponse.json({ error: '직원을 승인할 권한이 없습니다.' }, { status: 403 });
    }

    // 3. 승인 대상자 정보 조회
    const db = getAdminDb();
    const targetUserRef = db.collection('Users').doc(targetUid);
    const targetUserDoc = await targetUserRef.get();
    if (!targetUserDoc.exists) {
      return NextResponse.json({ error: '승인 대상 직원을 찾을 수 없습니다.' }, { status: 404 });
    }

    const targetData = targetUserDoc.data();

    // 4. 동일 회사 소속인지 검증
    if (targetData?.company_code !== myCompanyCode) {
      return NextResponse.json({ error: '동일한 소속의 직원만 승인할 수 있습니다.' }, { status: 403 });
    }

    // 5. 대상 role 보호 (master 또는 admin 대상 승인 시도 차단)
    if (targetData?.role === 'master' || targetData?.role === 'admin') {
      return NextResponse.json({ error: '관리자 또는 대표 계정은 승인할 수 없습니다.' }, { status: 403 });
    }

    // 6. 대상 서열 검사 (비master는 대상 직급 < 호출자 직급일 때만)
    if (myRole !== 'master') {
      const targetRank = (typeof targetData?.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, targetData.rank))
        ? (targetData.rank as RankType)
        : '사원';
      const targetWeight = RankWeight[targetRank] || RankWeight['사원'];
      if (targetWeight >= myWeight) {
        return NextResponse.json({ error: '동급 또는 상급 직원은 승인할 수 없습니다.' }, { status: 403 });
      }
    }

    // 7. 이미 승인된 경우
    if (targetData?.is_approved === true) {
      return NextResponse.json({ error: '이미 승인 완료된 직원입니다.' }, { status: 400 });
    }

    // 7-1. 지점 지정(BR-C1): body.branch_uid 가 오면 지점 마스터로 검증. 스위치 켠 회사는 지점 필수
    const update: Record<string, unknown> = { is_approved: true };
    const rawBranchUid = body?.branch_uid;
    if (rawBranchUid !== undefined && rawBranchUid !== null && rawBranchUid !== '') {
      const ref = typeof rawBranchUid === 'string' ? await resolveBranchRef(db, myCompanyCode, { branch_uid: rawBranchUid }) : null;
      if (!ref) return NextResponse.json({ error: '존재하지 않는 지점입니다.', code: 'BRANCH_NOT_FOUND' }, { status: 400 });
      update.branch_uid = ref.uid;
      update.branch = ref.name;
    } else {
      const switchOn = await readBranchSwitch(db, myCompanyCode);
      if (switchOn && !targetData?.branch_uid) {
        return NextResponse.json({ error: '승인할 직원의 지점을 지정하세요.', code: 'BRANCH_REQUIRED' }, { status: 400 });
      }
    }

    // 8. 승인 업데이트 및 WORM 기록
    await targetUserRef.update(update);

    await Promise.resolve(emitInsuranceEvent(db, {
      type: 'ACQUIRE',
      cc: myCompanyCode,
      uid: targetUid,
      name: targetData?.user_name || targetData?.name || '',
      date: targetData?.join_date,
      source: 'APPROVE_STAFF',
      workType: targetData?.work_type,
      actor: auth.userData,
    })).catch(() => {});

    try {
      await logWORMEvent({
        company_code: myCompanyCode,
        operator_uid: auth.uid,
        actionType: 'UPDATE',
        targetModule: 'Users.is_approved',
        targetId: targetUid,
        reason: '직원 승인',
        changesBefore: { is_approved: false },
        changesAfter: { is_approved: true },
      });
    } catch (e) {
      console.error('[WORM] Approve staff log failed:', e);
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
