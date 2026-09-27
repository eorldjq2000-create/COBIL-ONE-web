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
    const { company_code, userName, agreeMarketing, sessionId } = body;

    if (!company_code || !userName) {
      return NextResponse.json({ error: '필수 정보가 누락되었습니다.' }, { status: 400 });
    }

    const cleanCode = company_code.trim().toUpperCase();

    // Run atomic transaction
    await getAdminDb().runTransaction(async (transaction) => {
      const userRef = getAdminDb().collection('Users').doc(uid);
      const userDoc = await transaction.get(userRef);

      // 1. 이중 가입 방지
      if (userDoc.exists) {
        throw new Error('ALREADY_REGISTERED');
      }

      let actualCompanyCode = cleanCode;
      let targetBranchName = null;

      // 2. Check if the code is a branch code
      if (cleanCode.startsWith('BR-')) {
        const branchCodeRef = getAdminDb().collection('BranchCodes').doc(cleanCode);
        const branchCodeSnap = await transaction.get(branchCodeRef);
        if (branchCodeSnap.exists) {
          const bd = branchCodeSnap.data();
          actualCompanyCode = bd?.company_code;
          targetBranchName = bd?.branch_name;
        } else {
          throw new Error('INVALID_BRANCH_CODE');
        }
      }

      const companyRef = getAdminDb().collection('Companies').doc(actualCompanyCode);
      const companySnap = await transaction.get(companyRef);

      if (!companySnap.exists) {
        throw new Error('INVALID_COMPANY');
      }

      const companyData = companySnap.data();

      if (companyData?.planType === "PERSONAL") {
        throw new Error('PERSONAL_PLAN');
      }

      if (companyData?.is_blocked) {
        throw new Error('BLOCKED_COMPANY');
      }

      // 정원 초과 방지 (currentStaffCount 기반, 없으면 기존 maxStaff 로직 유지)
      let currentStaffCount = companyData?.currentStaffCount || 0;
      
      // 만약 currentStaffCount가 0이거나 없다면 (기존 데이터)
      if (currentStaffCount === 0) {
        // 백워드 호환성을 위해 Users를 센다. 단일 쿼리라 트랜잭션 내에서 조심스럽게 수행
        const usersSnap = await transaction.get(getAdminDb().collection('Users').where('company_code', '==', actualCompanyCode));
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

      // Users 문서 생성 (role: staff 지정, 승인 대기 상태로 시작)
      transaction.set(userRef, {
        uid: uid,
        email: decodedToken.email || '',
        company_code: actualCompanyCode,
        company_name: companyData?.company_name || null,
        branch: targetBranchName || null,
        role: 'staff',
        rank: '사원',
        custom_permissions: {},
        user_name: userName,
        permission_level: 1, // DB 규칙 척도(1~9, 대표 99). 사원 1
        is_approved: false,
        joined_at: now,
        sessionId: sessionId || '',
        marketing_consent: !!agreeMarketing,
        marketing_consent_date: agreeMarketing ? now : null
      });
    });

    return NextResponse.json({ success: true });

  } catch (error: any) {
    console.error('Register staff error:', error);
    if (error.message === 'ALREADY_REGISTERED') {
      return NextResponse.json({ error: '이미 가입된 유저이거나 소속된 회사가 있습니다.' }, { status: 409 });
    }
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
