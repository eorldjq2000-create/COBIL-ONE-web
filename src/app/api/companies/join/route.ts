import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { getPricingConfig } from '@/lib/billing/seatPolicy.server';
import { getSeatTable } from '@/lib/billing/seatPolicy';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/lib/legal/policyVersions';
import { apiError } from '@/lib/apiErrorResponse';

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

    const company_code = body?.company_code ?? body?.['companyCode'];

    if (!company_code || typeof company_code !== 'string') {
      return NextResponse.json({ error: '유효하지 않은 회사 코드입니다.' }, { status: 400 });
    }

    const cleanCompanyCode = company_code.trim().toUpperCase();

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
        if (existingCompanySnap.data()?.planType !== 'PERSONAL') {
          throw new Error('ALREADY_IN_COMPANY');
        }
      }

      const companyRef = getAdminDb().collection('Companies').doc(cleanCompanyCode);
      const companySnap = await transaction.get(companyRef);
      if (!companySnap.exists) throw new Error('INVALID_COMPANY');

      const companyData = companySnap.data();
      if (companyData?.status === 'DELETED' || companyData?.deleted_at) {
        throw new Error('INVALID_COMPANY');
      }
      if (companyData?.planType === 'PERSONAL') throw new Error('PERSONAL_PLAN');
      if (companyData?.is_blocked) throw new Error('BLOCKED_COMPANY');

      const pricing = await getPricingConfig(transaction);
      const seatTable = getSeatTable(companyData || {}, pricing);

      const usersCol = getAdminDb().collection('Users');
      const usersSnap = await transaction.get(usersCol.where('company_code', '==', cleanCompanyCode));
      const nonWithdrawn = (usersSnap?.docs || []).filter((d) => {
        const u = d.data();
        return u.status !== 'WITHDRAWN' && u.is_withdrawn !== true;
      }).length;

      const now = new Date();
      const invitesCol = getAdminDb().collection(`Companies/${cleanCompanyCode}/StaffInvites`);
      const pendingSnap = await transaction.get(invitesCol.where('status', '==', 'PENDING'));
      const pendingCount = (pendingSnap?.docs || []).filter((d) => {
        const exp = d.data()?.expires_at;
        return exp && exp.toDate() > now;
      }).length;

      if (nonWithdrawn + pendingCount >= seatTable.joinCap) {
        throw new Error('LIMIT_EXCEEDED');
      }

      transaction.update(companyRef, {
        invite_quota_rev: FieldValue.increment(1),
      });

      transaction.set(
        userRef,
        {
          uid,
          email: decodedToken.email || userSnap.data()?.email || '',
          company_code: cleanCompanyCode,
          company_name: companyData?.company_name || null,
          role: 'staff',
          rank: '사원',
          custom_permissions: {},
          branch: null,
          branch_id: null,
          branch_uid: null,
          allowed_branch_uids: [],
          permission_level: 1,
          joined_at: now,
          user_name: userSnap.data()?.user_name || decodedToken.name || decodedToken.email?.split('@')[0] || '직원',
          is_approved: false,
          planType: companyData?.planType || 'COMPANY_5',
          terms_agreed_at: now,
          terms_version: TERMS_VERSION,
          privacy_agreed_at: now,
          privacy_version: PRIVACY_VERSION,
        },
        { merge: true }
      );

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
        error: '회사의 직원 수 한도를 초과했습니다. 대표자에게 요금제 업그레이드를 요청하세요.',
      }, { status: 403 });
    }
    return apiError(error, '회사 참여 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
