import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { getPlanLimits } from '@/lib/planLimits';
import { verifyTokenWithMfa } from '@/lib/api-auth';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) {
      return NextResponse.json(
        { error: authResult.error === 'MFA_REQUIRED' ? 'MFA_REQUIRED' : (authResult.error || 'Unauthorized') },
        { status: authResult.status }
      );
    }
    
    const uid = authResult.uid;
    const decodedToken = authResult.decoded;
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

      const existingUserData = userSnap.data();
      const existingCompanyCode = existingUserData?.company_code;

      if (existingCompanyCode) {
        if (existingCompanyCode === cleanCompanyCode) {
          throw new Error('ALREADY_IN_COMPANY');
        }
        const existingCompanyRef = getAdminDb().collection('Companies').doc(existingCompanyCode);
        const existingCompanySnap = await transaction.get(existingCompanyRef);
        // eslint-disable-next-line no-restricted-syntax -- 기존 소속 회사 planType 검사
        if (existingCompanySnap.data()?.planType !== 'PERSONAL') {
          throw new Error('ALREADY_IN_COMPANY');
        }
      }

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
  } catch (error: unknown) {
    console.error('Join company error:', error);
    const err = error as { message?: string };
    if (err?.message === 'ALREADY_IN_COMPANY') {
      return NextResponse.json({ error: 'ALREADY_IN_COMPANY' }, { status: 409 });
    }
    if (err?.message === 'INVALID_COMPANY') {
      return NextResponse.json({ error: '유효하지 않은 회사 코드입니다.' }, { status: 404 });
    }
    if (err?.message === 'PERSONAL_PLAN') {
      return NextResponse.json({ error: '개인용 체험판 계정에는 직원을 가입시킬 수 없습니다.' }, { status: 400 });
    }
    if (err?.message === 'BLOCKED_COMPANY') {
      return NextResponse.json({ error: '현재 사용이 정지된 회사입니다.' }, { status: 403 });
    }
    if (err?.message === 'LIMIT_EXCEEDED') {
      return NextResponse.json({
        error: '회사의 직원 수 한도를 초과했습니다. 대표자에게 요금제 업그레이드를 요청하세요.'
      }, { status: 403 });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
