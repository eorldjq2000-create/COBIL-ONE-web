import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { emitInsuranceEvent } from '@/services/hr/insurance/emitInsuranceEvent';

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
    let leavingCompanyCode: string | null = null;
    let leavingUserName = '';
    let leavingUserData: any = null;

    await getAdminDb().runTransaction(async (transaction) => {
      const userRef = getAdminDb().collection('Users').doc(uid);
      const userSnap = await transaction.get(userRef);

      if (!userSnap.exists) {
        throw new Error('USER_NOT_FOUND');
      }

      const userData = userSnap.data();
      if (!userData || !userData.company_code) {
        throw new Error('NO_COMPANY');
      }

      if (userData.role === 'master') {
        throw new Error('MASTER_CANNOT_LEAVE');
      }

      leavingCompanyCode = userData.company_code;
      leavingUserName = userData.user_name || userData.name || '';
      leavingUserData = userData;

      const company_code = userData.company_code;
      const companyRef = getAdminDb().collection('Companies').doc(company_code);
      const companySnap = await transaction.get(companyRef);

      // Decrement staff count if company exists
      if (companySnap.exists) {
        const companyData = companySnap.data();
        const currentStaffCount = companyData?.currentStaffCount || 0;
        transaction.update(companyRef, {
          currentStaffCount: Math.max(0, currentStaffCount - 1),
        });
      }

      // Reset user fields to return to personal mode
      transaction.update(userRef, {
        company_code: null,
        company_name: null,
        role: 'personal',
        planType: 'PERSONAL',
        permission_level: 1,
        rank: '사원',
        custom_permissions: {},
        moduleAccess: {},
        dept_ids: [],
        branch: null,
        branch_id: null,
        branch_uid: null,
        allowed_branch_uids: [],
        is_approved: null, // Clear approval state
      });
    });

    if (leavingCompanyCode) {
      await Promise.resolve(emitInsuranceEvent(getAdminDb(), {
        type: 'LOSE',
        cc: leavingCompanyCode,
        uid,
        name: leavingUserName,
        source: 'LEAVE_COMPANY',
        actor: leavingUserData,
      })).catch(() => {});
    }

    return NextResponse.json({ success: true });

  } catch (error: any) {
    console.error('Leave company error:', error);
    if (error.message === 'USER_NOT_FOUND') {
      return NextResponse.json({ error: '사용자를 찾을 수 없습니다.' }, { status: 404 });
    }
    if (error.message === 'NO_COMPANY') {
      return NextResponse.json({ error: '소속된 회사가 없습니다.' }, { status: 400 });
    }
    if (error.message === 'MASTER_CANNOT_LEAVE') {
      return NextResponse.json({ error: '대표자는 퇴사할 수 없습니다. 회사 폐업을 진행해주세요.' }, { status: 400 });
    }
    return apiError(error, '퇴사 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
