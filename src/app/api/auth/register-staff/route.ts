import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { checkRateLimit } from '@/lib/rateLimit';
import { acceptStaffInvite, StaffInviteError } from '@/services/hr/acceptStaffInvite';
import { hashInviteCode } from '@/lib/hr/staffInvites/inviteCode';
import { getPricingConfig } from '@/lib/billing/seatPolicy.server';
import { getSeatTable, type ModuleId } from '@/lib/billing/seatPolicy';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/lib/legal/policyVersions';

const registerStaffBodySchema = z.object({
  company_code: z.string().min(1),
  userName: z.string().min(1),
  invite_code: z.string().max(20).nullable().optional(),
}).passthrough();

const ERROR_MAP: Record<string, { error: string; code: string; status: number }> = {
  ALREADY_REGISTERED: { error: '이미 가입된 유저이거나 소속된 회사가 있습니다.', code: 'ALREADY_REGISTERED', status: 409 },
  INVALID_COMPANY: { error: '유효하지 않은 회사 코드입니다.', code: 'INVALID_COMPANY', status: 404 },
  PERSONAL_PLAN: { error: '개인용 체험판 계정에는 직원을 가입시킬 수 없습니다.', code: 'PERSONAL_PLAN', status: 400 },
  BLOCKED_COMPANY: { error: '현재 사용이 정지된 회사입니다.', code: 'BLOCKED_COMPANY', status: 403 },
  LIMIT_EXCEEDED: { error: '회사의 직원 수 한도를 초과했습니다.', code: 'LIMIT_EXCEEDED', status: 403 },
  INVALID_BRANCH_CODE: { error: '유효하지 않은 지점 코드입니다.', code: 'INVALID_BRANCH_CODE', status: 400 },
};

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch {
      return NextResponse.json({ error: 'Invalid token', code: 'INVALID_TOKEN' }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return NextResponse.json({ error: '잘못된 입력 형식입니다.', code: 'INVALID_INPUT' }, { status: 400 });
    }

    if (rawBody.agreeTerms !== true || rawBody.agreePrivacy !== true) {
      return NextResponse.json({ error: 'REQUIRED_CONSENT_MISSING' }, { status: 400 });
    }

    const parseResult = registerStaffBodySchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', code: 'INVALID_INPUT' }, { status: 400 });
    }

    const { company_code, userName, agreeMarketing, sessionId } = rawBody;
    const invite_code = parseResult.data.invite_code ? parseResult.data.invite_code.trim() : undefined;

    if (invite_code) {
      const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'ip_unknown';
      const rateLimitKey = `register_invite:${clientIp}:${uid}`;
      const rateLimit = await checkRateLimit(rateLimitKey, 10, 600);
      if (!rateLimit.success) {
        return NextResponse.json(
          { error: '너무 많은 가입 시도가 발생했습니다. 잠시 후 다시 시도해주세요.', code: 'RATE_LIMITED' },
          { status: 429 }
        );
      }
    }

    const cleanCode = company_code.trim().toUpperCase();

    await getAdminDb().runTransaction(async (transaction) => {
      const userRef = getAdminDb().collection('Users').doc(uid);
      const userDoc = await transaction.get(userRef);

      if (userDoc.exists) throw new Error('ALREADY_REGISTERED');

      let actualCompanyCode = cleanCode;
      let targetBranchName: string | null = null;

      if (cleanCode.startsWith('BR-')) {
        const branchCodeRef = getAdminDb().collection('BranchCodes').doc(cleanCode);
        const branchCodeSnap = await transaction.get(branchCodeRef);
        if (branchCodeSnap.exists) {
          const bd = branchCodeSnap.data();
          actualCompanyCode = bd?.company_code;
          targetBranchName = bd?.branch_name || null;
        } else {
          throw new Error('INVALID_BRANCH_CODE');
        }
      }

      const companyRef = getAdminDb().collection('Companies').doc(actualCompanyCode);
      const companySnap = await transaction.get(companyRef);
      if (!companySnap.exists) throw new Error('INVALID_COMPANY');

      const companyData = companySnap.data();
      if (companyData?.planType === 'PERSONAL') throw new Error('PERSONAL_PLAN');
      if (companyData?.is_blocked) throw new Error('BLOCKED_COMPANY');

      const pricing = await getPricingConfig(transaction);
      const seatTable = getSeatTable(companyData || {}, pricing);
      const now = new Date();

      if (invite_code) {
        const compDoc = getAdminDb().collection('Companies').doc(actualCompanyCode);
        const invitesCol = compDoc.collection('StaffInvites');
        let explicitModuleAccess: ModuleId[] | undefined = undefined;
        const codeHash = hashInviteCode(actualCompanyCode, invite_code);
        const inviteSnap = await transaction.get(invitesCol.where('code_hash', '==', codeHash));
        if (inviteSnap && !inviteSnap.empty && inviteSnap.docs?.[0]) {
          const invData = inviteSnap.docs[0].data();
          if (Array.isArray(invData.module_access)) explicitModuleAccess = invData.module_access;
        }

        const accepted = await acceptStaffInvite({
          transaction,
          company_code: actualCompanyCode,
          inviteCode: invite_code,
          uid,
          targetBranchName,
        });

        transaction.update(companyRef, {
          invite_quota_rev: FieldValue.increment(1),
        });

        const userDataToSet: Record<string, unknown> = {
          uid, email: decodedToken.email || '',
          company_code: actualCompanyCode, company_name: companyData?.company_name || null,
          branch: accepted.branch, role: 'staff', rank: accepted.rank, custom_permissions: {},
          user_name: accepted.user_name, permission_level: accepted.permission_level,
          is_approved: true, joined_at: now, join_date: accepted.join_date,
          employee_id: accepted.employee_id, phone: accepted.phone, department: accepted.department,
          invited_via: accepted.inviteId, sessionId: sessionId || '',
          marketing_consent: Boolean(agreeMarketing),
          marketing_consent_date: agreeMarketing ? now : null,
          terms_agreed_at: now, terms_version: TERMS_VERSION,
          privacy_agreed_at: now, privacy_version: PRIVACY_VERSION,
        };
        if (explicitModuleAccess !== undefined) {
          userDataToSet.moduleAccess = explicitModuleAccess;
        }

        transaction.set(userRef, userDataToSet);
      } else {
        const usersCol = getAdminDb().collection('Users');
        const usersSnap = await transaction.get(usersCol.where('company_code', '==', actualCompanyCode));
        const nonWithdrawn = (usersSnap?.docs || []).filter((d) => {
          const u = d.data();
          return u.status !== 'WITHDRAWN' && u.is_withdrawn !== true;
        }).length;

        const invitesCol = getAdminDb().collection(`Companies/${actualCompanyCode}/StaffInvites`);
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

        transaction.set(userRef, {
          uid, email: decodedToken.email || '',
          company_code: actualCompanyCode, company_name: companyData?.company_name || null,
          branch: targetBranchName, role: 'staff', rank: '사원', custom_permissions: {},
          user_name: userName, permission_level: 1, is_approved: false, joined_at: now,
          sessionId: sessionId || '', marketing_consent: Boolean(agreeMarketing),
          marketing_consent_date: agreeMarketing ? now : null,
          terms_agreed_at: now, terms_version: TERMS_VERSION,
          privacy_agreed_at: now, privacy_version: PRIVACY_VERSION,
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof StaffInviteError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    const msg = (error as { message?: string })?.message || '';
    const mapped = ERROR_MAP[msg];
    if (mapped) {
      return NextResponse.json({ error: mapped.error, code: mapped.code }, { status: mapped.status });
    }
    return apiError(error, '직원 가입 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
