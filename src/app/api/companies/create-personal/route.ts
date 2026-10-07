import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { DEFAULT_SIGNUP_TOKENS, expiresAtFor } from '@/lib/tokens/tokenPolicy';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/lib/legal/policyVersions';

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

    const body = await req.json().catch(() => null);
    if (body?.agreeTerms !== true || body?.agreePrivacy !== true) {
      return NextResponse.json({ error: 'REQUIRED_CONSENT_MISSING' }, { status: 400 });
    }

    const userRef = getAdminDb().collection('Users').doc(uid);
    const userSnap = await userRef.get();
    const existingCompanyCode = userSnap.data()?.company_code;
    if (existingCompanyCode && existingCompanyCode !== uid) {
      return NextResponse.json(
        { error: 'ALREADY_IN_COMPANY', message: '먼저 현재 회사에서 나가기를 해 주세요.' },
        { status: 409 }
      );
    }

    const now = new Date();

    const companyRef = getAdminDb().collection('Companies').doc(uid);
    const companySnap = await companyRef.get();
    
    const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
    
    if (!companySnap.exists) {
      await companyRef.set({
        company_code: uid,
        company_name: "개인용 창고",
        master_uid: uid,
        planType: "TRIAL",
        subscriptionStatus: "TRIAL",
        trial_ends_at: trialEndsAt,
        maxStaff: 50,
        maxLists: 50,
        ai_token_balance: DEFAULT_SIGNUP_TOKENS,
        token_lots_migrated_at: now,
        created_at: now
      });

      if ('collection' in companyRef) {
        const lotRef = companyRef.collection('TokenLots').doc('SIGNUP');
        await lotRef.set({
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
        await ledgerRef.set({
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
    }

    await userRef.set({
      uid: uid,
      email: decodedToken.email || userSnap.data()?.email,
      company_code: uid,
      company_name: "개인용 창고",
      role: "personal",
      planType: "TRIAL",
      permission_level: 99,
      rank: "대표",
      user_name: userSnap.data()?.user_name || decodedToken.name || decodedToken.email?.split('@')[0] || "사용자",
      subscriptionStatus: "TRIAL",
      trial_ends_at: trialEndsAt,
      maxStaff: 50,
      maxLists: 50,
      joined_at: now,
      terms_agreed_at: now,
      terms_version: TERMS_VERSION,
      privacy_agreed_at: now,
      privacy_version: PRIVACY_VERSION,
    }, { merge: true });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
