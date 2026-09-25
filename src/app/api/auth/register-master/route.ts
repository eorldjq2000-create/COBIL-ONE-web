import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';

const generateCompanyCode = () => Math.random().toString(36).substring(2, 10).toUpperCase();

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
    const { companyName, userName, agreeMarketing, sessionId } = body;

    if (!companyName || !userName) {
      return NextResponse.json({ error: '필수 정보가 누락되었습니다.' }, { status: 400 });
    }

    // Run atomic transaction
    const result = await getAdminDb().runTransaction(async (transaction) => {
      const userRef = getAdminDb().collection('Users').doc(uid);
      const userDoc = await transaction.get(userRef);

      // 1. 이중 가입 방지 (봇 어뷰징 방어겸용 - 1 Auth 계정당 1번만 가능)
      if (userDoc.exists) {
        throw new Error('ALREADY_REGISTERED');
      }

      // 2. 고유 회사 코드 생성 (충돌 방지 로직)
      let company_code = '';
      let isUnique = false;
      for (let i = 0; i < 5; i++) {
        company_code = generateCompanyCode();
        const companyRef = getAdminDb().collection('Companies').doc(company_code);
        const companySnap = await transaction.get(companyRef);
        if (!companySnap.exists) {
          isUnique = true;
          break;
        }
      }

      if (!isUnique) {
        throw new Error('CODE_COLLISION');
      }

      const companyRef = getAdminDb().collection('Companies').doc(company_code);

      const now = new Date();
      const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();

      // 3. Companies 문서 생성 (currentStaffCount = 1 포함)
      transaction.set(companyRef, {
        company_code,
        company_name: companyName,
        master_uid: uid,
        planType: 'FREE',
        subscriptionStatus: 'TRIAL',
        trial_ends_at: trialEndsAt,
        maxStaff: 1,
        maxLists: 9999,
        currentStaffCount: 1,
        created_at: now
      });

      // 4. Users 문서 생성 (role: master 지정)
      transaction.set(userRef, {
        uid: uid,
        email: decodedToken.email || '',
        company_code,
        company_name: companyName,
        role: 'master',
        rank: '대표',
        user_name: userName,
        permission_level: 99,
        planType: 'FREE',
        subscriptionStatus: 'TRIAL',
        trial_ends_at: trialEndsAt,
        maxStaff: 1,
        maxLists: 9999,
        joined_at: now,
        sessionId: sessionId || '',
        marketing_consent: !!agreeMarketing,
        marketing_consent_date: agreeMarketing ? now : null
      });

      return company_code;
    });

    return NextResponse.json({
      success: true,
      company_code: result,
      // eslint-disable-next-line no-restricted-syntax -- API response payload backwards compatibility
      companyCode: result
    });

  } catch (error: any) {
    console.error('Register master error:', error);
    if (error.message === 'ALREADY_REGISTERED') {
      return NextResponse.json({ error: '이미 가입된 유저이거나 소속된 회사가 있습니다.' }, { status: 409 });
    }
    if (error.message === 'CODE_COLLISION') {
      return NextResponse.json({ error: '코드 생성 충돌. 다시 시도해주세요.' }, { status: 500 });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
