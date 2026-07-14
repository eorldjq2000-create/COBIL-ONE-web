import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';

const RankWeight: Record<string, number> = {
  "사원": 1, "대리": 3, "과장": 4, "차장": 5,
  "부장": 6, "지점장": 6, "이사": 7, "대표": 99
};

async function getCallerInfo(token: string) {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
  const decoded = await verifyFirebaseIdToken(token, projectId);
  const db = getAdminDb();
  const myDoc = await db.collection('Users').doc(decoded.uid).get();
  if (!myDoc.exists) throw new Error('Caller not found');
  const myData = myDoc.data()!;
  return {
    uid: decoded.uid,
    company_code: myData.company_code,
    role: myData.role,
    rank: myData.rank || (myData.role === 'master' ? '대표' : '사원'),
    weight: RankWeight[myData.rank || (myData.role === 'master' ? '대표' : '사원')] || 1,
    branch: myData.branch || null,
    db
  };
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];

    let caller;
    try {
      caller = await getCallerInfo(token);
    } catch (e) {
      return NextResponse.json({ error: 'Invalid token or user not found' }, { status: 401 });
    }

    const { action, targetUid, payload } = await req.json();
    if (!targetUid || !action) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const { db, uid: myUid, company_code: myCompany, role: myRole, weight: myWeight } = caller;
    const isMaster = myRole === 'master';
    const isDirectorOrAbove = isMaster || myWeight >= RankWeight['이사'];
    const isManagerOrAbove = myWeight >= RankWeight['지점장'];

    // 대상 직원 조회
    const targetRef = db.collection('Users').doc(targetUid);
    const targetDoc = await targetRef.get();
    if (!targetDoc.exists) {
      return NextResponse.json({ error: '대상 직원을 찾을 수 없습니다.' }, { status: 404 });
    }
    const targetData = targetDoc.data()!;
    const targetWeight = RankWeight[targetData.rank || '사원'] || 1;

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
        await targetRef.update({
          company_code: null,
          company_name: null,
          role: 'user',
          planType: 'PERSONAL',
          permission_level: 0,
          rank: '사원'
        });
        return NextResponse.json({ success: true });
      }

      case 'changeRank': {
        // 직급 변경
        if (!isManagerOrAbove || myWeight <= targetWeight) {
          return NextResponse.json({ error: '본인보다 높은 직급으로 변경하거나 동급/상급자의 직급은 변경할 수 없습니다.' }, { status: 403 });
        }
        const { rank } = payload;
        if (!rank) return NextResponse.json({ error: '직급 정보가 필요합니다.' }, { status: 400 });
        const newWeight = RankWeight[rank] || 1;
        if (newWeight >= myWeight) {
          return NextResponse.json({ error: '본인 직급 이상으로 변경할 수 없습니다.' }, { status: 403 });
        }
        await targetRef.update({ rank, permission_level: newWeight });
        return NextResponse.json({ success: true });
      }

      case 'changeBranch': {
        // 지점 변경
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '이사급 이상만 직원의 지점을 변경할 수 있습니다.' }, { status: 403 });
        }
        const { branch } = payload;
        await targetRef.update({ branch: branch || null });
        return NextResponse.json({ success: true });
      }

      case 'savePermissions': {
        // 세부 권한 저장
        if (!isManagerOrAbove) {
          return NextResponse.json({ error: '지점장급 이상만 권한을 수정할 수 있습니다.' }, { status: 403 });
        }
        const { custom_permissions, birth_date } = payload;
        if (!custom_permissions) return NextResponse.json({ error: '권한 정보가 필요합니다.' }, { status: 400 });
        // 대표 전용 권한은 master만 부여 가능
        if (custom_permissions.canViewAllPayroll === true && !isMaster) {
          return NextResponse.json({ error: '전체 급여 열람 권한은 대표만 부여할 수 있습니다.' }, { status: 403 });
        }
        await targetRef.update({ 
          custom_permissions,
          birth_date: birth_date || null
        });
        return NextResponse.json({ success: true });
      }

      case 'immediateTransfer': {
        // 즉시 인사이동 (이사/대표 전용)
        if (!isDirectorOrAbove) {
          return NextResponse.json({ error: '이사급 이상만 즉시 인사이동할 수 있습니다.' }, { status: 403 });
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
        const { transferId, toBranch, staffUid } = payload;
        if (!transferId || !toBranch || !staffUid) {
          return NextResponse.json({ error: '인사이동 정보가 부족합니다.' }, { status: 400 });
        }
        // 이동 대상 직원 업데이트
        await db.collection('Users').doc(staffUid).update({
          branch: toBranch,
          custom_permissions: {}
        });
        // 인사이동 문서 상태 업데이트
        await db.collection('Companies').doc(myCompany).collection('BranchTransfers').doc(transferId).update({
          status: 'APPROVED'
        });
        return NextResponse.json({ success: true });
      }

      case 'rejectTransfer': {
        // 인사이동 거절
        if (!isManagerOrAbove) {
          return NextResponse.json({ error: '지점장급 이상만 인사이동을 거절할 수 있습니다.' }, { status: 403 });
        }
        const { transferId } = payload;
        if (!transferId) return NextResponse.json({ error: '인사이동 ID가 필요합니다.' }, { status: 400 });
        await db.collection('Companies').doc(myCompany).collection('BranchTransfers').doc(transferId).update({
          status: 'REJECTED'
        });
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: '알 수 없는 액션입니다.' }, { status: 400 });
    }

  } catch (error: any) {
    console.error('staff-update error:', error);
    return NextResponse.json({ error: error.message || '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
