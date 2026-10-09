import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { isPortalClaim } from '@/lib/portal/portalClaim';
import { DEFAULT_SIGNUP_TOKENS, expiresAtFor } from '@/lib/tokens/tokenPolicy';
import { TERMS_VERSION, PRIVACY_VERSION, DPA_VERSION } from '@/lib/legal/policyVersions';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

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

    if (isPortalClaim(decodedToken)) {
      return NextResponse.json({ error: 'PORTAL_ACCOUNT', code: 'PORTAL_ACCOUNT' }, { status: 403 });
    }

    const uid = decodedToken.uid;
    const body = await req.json();
    const { companyName, userName, agreeTerms, agreePrivacy, agreeDpa, agreeMarketing, sessionId } = body;

    if (agreeTerms !== true || agreePrivacy !== true || agreeDpa !== true) {
      return NextResponse.json({ error: 'REQUIRED_CONSENT_MISSING' }, { status: 400 });
    }

    if (!companyName || !userName) {
      return NextResponse.json({ error: '필수 정보가 누락되었습니다.' }, { status: 400 });
    }
    const ip = getClientIp(req);
    const [rateLimitUid, rateLimitIp] = await Promise.all([
      checkRateLimit(`register_master_uid_${uid}`, 5, 3600), checkRateLimit(`register_master_ip_${ip}`, 20, 3600),
    ]);

    if (!rateLimitUid.success || !rateLimitIp.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '3600' } }
      );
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

      // 3. Companies 문서 생성 (seat_assignment_started_at 포함)
      transaction.set(companyRef, {
        company_code,
        company_name: companyName,
        master_uid: uid,
        planType: 'FREE',
        subscriptionStatus: 'TRIAL',
        trial_ends_at: trialEndsAt,
        maxStaff: 1,
        maxLists: 9999,
        branch_isolation: true,
        seat_assignment_started_at: now,
        ai_token_balance: DEFAULT_SIGNUP_TOKENS,
        token_lots_migrated_at: now,
        created_at: now,
        dpa_agreed_at: now,
        dpa_version: DPA_VERSION,
      });

      // 3-1. Branches/HQ 본사 지점 문서 생성
      if ('collection' in companyRef) {
        const hqRef = companyRef.collection('Branches').doc('HQ');
        transaction.set(hqRef, {
          name: '본사',
          status: 'ACTIVE',
          is_hq: true,
          created_at: now,
        });

        // 3-2 & 3-3. SIGNUP 보너스 묶음 및 원장 생성
        const lotRef = companyRef.collection('TokenLots').doc('SIGNUP');
        transaction.set(lotRef, {
          kind: 'BONUS',
          source: 'SIGNUP',
          granted: DEFAULT_SIGNUP_TOKENS,
          remaining: DEFAULT_SIGNUP_TOKENS,
          paid_won: null,
          unit_price_won: null,
          purchased_at: now,
          expires_at: expiresAtFor('BONUS', now),
          payment_id: null,
          status: 'ACTIVE',
          notice_sent_at: null,
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });

        const ledgerRef = companyRef.collection('CoinTransactions').doc();
        transaction.set(ledgerRef, {
          type: 'SIGNUP',
          amount: DEFAULT_SIGNUP_TOKENS,
          status: 'COMPLETED',
          description: '가입 혜택',
          uid,
          allocations: [{ lot_id: 'SIGNUP', kind: 'BONUS', amount: DEFAULT_SIGNUP_TOKENS }],
          balance_after: DEFAULT_SIGNUP_TOKENS,
          created_at: FieldValue.serverTimestamp(),
        });
      }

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
        marketing_consent_date: agreeMarketing ? now : null,
        terms_agreed_at: now,
        terms_version: TERMS_VERSION,
        privacy_agreed_at: now,
        privacy_version: PRIVACY_VERSION,
        dpa_agreed_at: now,
        dpa_version: DPA_VERSION,
      });

      return company_code;
    });

    return NextResponse.json({
      success: true,
      company_code: result,
      // eslint-disable-next-line no-restricted-syntax -- API response payload backwards compatibility
      companyCode: result
    });

  } catch (error: unknown) {
    console.error('Register master error:', error);
    const msg = (error as { message?: string })?.message;
    if (msg === 'ALREADY_REGISTERED') {
      return NextResponse.json({ error: '이미 가입된 유저이거나 소속된 회사가 있습니다.' }, { status: 409 });
    }
    if (msg === 'CODE_COLLISION') {
      return NextResponse.json({ error: '코드 생성 충돌. 다시 시도해주세요.' }, { status: 500 });
    }
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
