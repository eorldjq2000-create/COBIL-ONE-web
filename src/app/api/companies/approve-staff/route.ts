import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';

const RankWeight: Record<string, number> = {
  "사원": 1,
  "대리": 3,
  "과장": 4,
  "차장": 5,
  "부장": 6,
  "이사": 7,
  "대표": 99
};

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const myUid = decodedToken.uid;
    const body = await req.json();
    const { targetUid } = body;

    if (!targetUid) {
      return NextResponse.json({ error: '대상 직원 식별자가 필요합니다.' }, { status: 400 });
    }

    // 1. 요청자(나)의 정보 조회
    const db = getAdminDb();
    const myUserDoc = await db.collection('Users').doc(myUid).get();
    if (!myUserDoc.exists) {
      return NextResponse.json({ error: '요청자 정보를 찾을 수 없습니다.' }, { status: 403 });
    }

    const myData = myUserDoc.data();
    const myRole = myData?.role;
    const myRank = myData?.rank || (myRole === 'master' ? '대표' : '사원');
    const myWeight = RankWeight[myRank] || 1;
    const myCompanyCode = myData?.company_code;

    // 2. 권한 검증 (대표이거나 부장급 이상이어야 함)
    const hasAuthority = myRole === 'master' || myWeight >= 6;
    if (!hasAuthority || !myCompanyCode) {
      return NextResponse.json({ error: '직원을 승인할 권한이 없습니다.' }, { status: 403 });
    }

    // 3. 승인 대상자 정보 조회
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

    // 5. 이미 승인된 경우
    if (targetData?.is_approved === true) {
      return NextResponse.json({ error: '이미 승인 완료된 직원입니다.' }, { status: 400 });
    }

    // 6. 승인 업데이트
    await targetUserRef.update({
      is_approved: true
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Approve staff API error:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
