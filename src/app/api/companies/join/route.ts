import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { getPlanLimits } from '@/lib/planLimits';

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
    
    const uid = decodedToken.uid;
    const body = await req.json();
    // eslint-disable-next-line no-restricted-syntax -- join-company/page.tsx가 JSON 바디로 companyCode를 전송함
    const { companyCode: company_code } = body;

    if (!company_code || typeof company_code !== 'string') {
      return NextResponse.json({ error: '유효하지 않은 회사 코드입니다.' }, { status: 400 });
    }

    const cleanCompanyCode = company_code.trim().toUpperCase();

    // Run atomic transaction
    const companyName = await getAdminDb().runTransaction(async (transaction) => {
      const userRef = getAdminDb().collection('Users').doc(uid);
      const userSnap = await transaction.get(userRef);

      const companyRef = getAdminDb().collection('Companies').doc(cleanCompanyCode);
      const companySnap = await transaction.get(companyRef);

      if (!companySnap.exists) {
        throw new Error('INVALID_COMPANY');
      }

      const companyData = companySnap.data();

      if (companyData?.status === 'DELETED' || companyData?.deleted_at) {
        throw new Error('INVALID_COMPANY');
      }

      // eslint-disable-next-line no-restricted-syntax -- Companies 문서의 기존 planType 필드
      if (companyData?.planType === "PERSONAL") {
        throw new Error('PERSONAL_PLAN');
      }

      if (companyData?.is_blocked) {
        throw new Error('BLOCKED_COMPANY');
      }

      // 정원 초과 방지
      let currentStaffCount = companyData?.currentStaffCount || 0;
      if (currentStaffCount === 0) {
        const usersSnap = await transaction.get(getAdminDb().collection('Users').where('company_code', '==', cleanCompanyCode));
        currentStaffCount = usersSnap.size;
      }

      const planLimits = getPlanLimits(companyData);
      let maxStaff = planLimits.maxStaff;

      if (currentStaffCount >= maxStaff) {
        throw new Error('LIMIT_EXCEEDED');
      }

      // currentStaffCount 업데이트 (+1)
      transaction.update(companyRef, {
        currentStaffCount: currentStaffCount + 1
      });

      const now = new Date();

      // Users 문서 업데이트 (role: staff 지정, 승인 대기 상태로 설정 및 직급/권한 초기화)
      transaction.set(userRef, {
        uid: uid,
        email: decodedToken.email || userSnap.data()?.email || '',
        company_code: cleanCompanyCode,
        company_name: companyData?.company_name || null,
        role: 'staff',
        rank: '사원',
        custom_permissions: {},
        branch: null,
        branch_id: null,
        permission_level: 1,
        joined_at: now,
        user_name: userSnap.data()?.user_name || decodedToken.name || decodedToken.email?.split('@')[0] || '직원',
        is_approved: false, // 승인 대기 상태로 시작
        // eslint-disable-next-line no-restricted-syntax -- Users 문서의 기존 planType 필드(클라이언트 및 AuthContext에서 읽음)
        planType: companyData?.planType || 'COMPANY_5'
      }, { merge: true });

      return companyData?.company_name;
    });

    return NextResponse.json({ success: true, companyName });
  } catch (error: any) {
    console.error('Join company error:', error);
    if (error.message === 'INVALID_COMPANY') {
      return NextResponse.json({ error: '유효하지 않은 회사 코드입니다.' }, { status: 404 });
    }
    if (error.message === 'PERSONAL_PLAN') {
      return NextResponse.json({ error: '개인용 체험판 계정에는 직원을 가입시킬 수 없습니다.' }, { status: 400 });
    }
    if (error.message === 'BLOCKED_COMPANY') {
      return NextResponse.json({ error: '현재 사용이 정지된 회사입니다.' }, { status: 403 });
    }
    if (error.message === 'LIMIT_EXCEEDED') {
      return NextResponse.json({ error: '회사의 직원 수 한도를 초과했습니다. 대표자에게 요금제 업그레이드를 요청하세요.' }, { status: 403 });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
