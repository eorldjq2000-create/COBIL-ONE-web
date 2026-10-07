import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankWeight, RankType } from '@/constants/rankWeight';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { action, targetUid, payload } = await req.json();
    if (!targetUid || !action) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const myUid = auth.uid;
    const myData = auth.userData;
    const db = getAdminDb();
    const myCompany = myData.company_code;
    const myRole = myData.role;
    const myRank = (typeof myData.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, myData.rank))
      ? (myData.rank as RankType) : (myRole === 'master' ? '대표' : '사원');
    const myWeight = RankWeight[myRank] || RankWeight['사원'];

    const isMaster = myRole === 'master';
    const isDirectorOrAbove = isMaster || myWeight >= RankWeight['이사'];
    const isManagerOrAbove = myWeight >= RankWeight['부장'];

    // 대상 직원 조회
    const targetRef = db.collection('Users').doc(targetUid);
    const targetDoc = await targetRef.get();
    if (!targetDoc.exists) {
      return NextResponse.json({ error: '대상 직원을 찾을 수 없습니다.' }, { status: 404 });
    }
    const targetData = targetDoc.data()!;
    const targetRank = (typeof targetData.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, targetData.rank))
      ? (targetData.rank as RankType) : '사원';
    const targetWeight = RankWeight[targetRank] || RankWeight['사원'];

    // 같은 회사 소속 체크
    if (targetData.company_code !== myCompany) {
      return NextResponse.json({ error: '같은 회사의 직원만 관리할 수 있습니다.' }, { status: 403 });
    }

    // === 액션별 처리 ===
    switch (action) {

      case 'changeName': {
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '이사급 이상만 직원의 이름을 수정할 수 있습니다.' }, { status: 403 });
        }
        if (!isMaster && targetUid !== myUid && targetWeight >= myWeight) {
          return NextResponse.json({ error: '동급 또는 상급자의 이름은 수정할 수 없습니다.' }, { status: 403 });
        }
        const { name } = payload;
        if (!name) return NextResponse.json({ error: '이름 정보가 필요합니다.' }, { status: 400 });
        await targetRef.update({ user_name: name });
        return NextResponse.json({ success: true });
      }

      case 'revoke': {
        // 직원 접근 권한 해제
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '이사급 이상만 직원을 내보낼 수 있습니다.' }, { status: 403 });
        }
        if (targetUid === myUid) {
          return NextResponse.json({ error: '본인을 내보낼 수 없습니다.' }, { status: 400 });
        }
        if (!isMaster && targetWeight >= myWeight) {
          return NextResponse.json({ error: '동급 또는 상급자의 직원은 내보낼 수 없습니다.' }, { status: 403 });
        }
        await targetRef.update({
          company_code: null, company_name: null, role: 'user', planType: 'PERSONAL', permission_level: 0, rank: '사원',
          custom_permissions: {}, moduleAccess: {}, dept_ids: [], branch: null, branch_id: null,
        });
        return NextResponse.json({ success: true });
      }

      case 'changeBranch': {
        // 지점 변경
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '이사급 이상만 직원의 지점을 변경할 수 있습니다.' }, { status: 403 });
        }
        if (!isMaster && targetUid !== myUid && targetWeight >= myWeight) {
          return NextResponse.json({ error: '동급 또는 상급자의 지점은 변경할 수 없습니다.' }, { status: 403 });
        }
        const { branch } = payload;
        await targetRef.update({ branch: branch || null });
        return NextResponse.json({ success: true });
      }

      case 'immediateTransfer': {
        // 즉시 인사이동 (이사/대표 전용)
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '이사급 이상만 즉시 인사이동할 수 있습니다.' }, { status: 403 });
        }
        if (targetUid === myUid) {
          return NextResponse.json({ error: '본인을 인사이동할 수 없습니다.' }, { status: 400 });
        }
        if (!isMaster && targetWeight >= myWeight) {
          return NextResponse.json({ error: '동급 또는 상급자는 인사이동할 수 없습니다.' }, { status: 403 });
        }
        const { toBranch } = payload;
        if (!toBranch) return NextResponse.json({ error: '이동할 지점 정보가 필요합니다.' }, { status: 400 });
        await targetRef.update({ branch: toBranch, custom_permissions: {} });
        return NextResponse.json({ success: true });
      }

      case 'acceptTransfer': {
        // 인사이동 승인
        if (!isManagerOrAbove) {
          return NextResponse.json({ error: '지점장급 이상만 인사이동을 승인할 수 있습니다.' }, { status: 403 });
        }
        const { transferId, staffUid } = payload;
        if (!transferId || !staffUid) {
          return NextResponse.json({ error: '인사이동 정보가 부족합니다.' }, { status: 400 });
        }
        const transferRef = db.collection('Companies').doc(myCompany).collection('BranchTransfers').doc(transferId);
        const transferDoc = await transferRef.get();
        if (!transferDoc.exists) {
          return NextResponse.json({ error: '인사이동 요청을 찾을 수 없습니다.' }, { status: 404 });
        }
        const transferData = transferDoc.data()!;
        if (transferData.status !== 'PENDING') {
          return NextResponse.json({ error: '대기 중인 인사이동 요청만 승인할 수 있습니다.' }, { status: 409 });
        }
        if (transferData.staff_uid !== staffUid) {
          return NextResponse.json({ error: '대상 직원 정보가 일치하지 않습니다.' }, { status: 400 });
        }

        const staffRef = db.collection('Users').doc(staffUid);
        const staffDoc = await staffRef.get();
        if (!staffDoc.exists) {
          return NextResponse.json({ error: '대상 직원을 찾을 수 없습니다.' }, { status: 404 });
        }
        const staffData = staffDoc.data()!;
        if (staffData.company_code !== myCompany) {
          return NextResponse.json({ error: '같은 회사의 직원만 관리할 수 있습니다.' }, { status: 403 });
        }
        const staffRank = (typeof staffData.rank === 'string' && Object.prototype.hasOwnProperty.call(RankWeight, staffData.rank))
          ? (staffData.rank as RankType) : '사원';
        const staffWeight = RankWeight[staffRank] || RankWeight['사원'];
        if (!isMaster && staffWeight >= myWeight) {
          return NextResponse.json({ error: '동급 또는 상급자의 인사이동은 승인할 수 없습니다.' }, { status: 403 });
        }

        const batch = db.batch();
        batch.update(staffRef, { branch: transferData.to_branch, custom_permissions: {} });
        batch.update(transferRef, { status: 'APPROVED' });
        await batch.commit();

        return NextResponse.json({ success: true });
      }

      case 'rejectTransfer': {
        // 인사이동 거절
        if (!isManagerOrAbove) {
          return NextResponse.json({ error: '지점장급 이상만 인사이동을 거절할 수 있습니다.' }, { status: 403 });
        }
        const { transferId } = payload;
        if (!transferId) return NextResponse.json({ error: '인사이동 ID가 필요합니다.' }, { status: 400 });
        const transferRef = db.collection('Companies').doc(myCompany).collection('BranchTransfers').doc(transferId);
        const transferDoc = await transferRef.get();
        if (!transferDoc.exists) {
          return NextResponse.json({ error: '인사이동 요청을 찾을 수 없습니다.' }, { status: 404 });
        }
        const transferData = transferDoc.data()!;
        if (transferData.status !== 'PENDING') {
          return NextResponse.json({ error: '대기 중인 인사이동 요청만 거절할 수 있습니다.' }, { status: 409 });
        }
        await transferRef.update({
          status: 'REJECTED'
        });
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: '알 수 없는 액션입니다.' }, { status: 400 });
    }

  } catch (error: any) {
    return apiError(error);
  }
}
