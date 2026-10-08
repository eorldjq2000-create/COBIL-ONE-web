import { NextRequest, NextResponse } from 'next/server';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';

export interface GuardSuccess {
  uid: string;
  company_code: string;
  userData: any;
}

export async function guardInsuranceRequest(
  req: NextRequest,
  permissionCheck?: (userData: any) => boolean
): Promise<{ success: true; context: GuardSuccess } | { success: false; response: NextResponse }> {
  const authResult = await verifyTokenWithMfa(req);
  if ('error' in authResult) {
    return {
      success: false,
      response: NextResponse.json({ error: authResult.error }, { status: authResult.status }),
    };
  }

  const { userData, uid } = authResult;
  const company_code = userData?.company_code;
  if (!company_code) {
    return {
      success: false,
      response: NextResponse.json({ error: 'No company' }, { status: 400 }),
    };
  }

  const hasModule = await checkCompanyModules(company_code, ['hr'], userData?.role);
  if (!hasModule) {
    return {
      success: false,
      response: NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 }),
    };
  }

  if (permissionCheck && !permissionCheck(userData)) {
    return {
      success: false,
      response: NextResponse.json({ error: '해당 작업에 대한 권한이 없습니다.' }, { status: 403 }),
    };
  }

  return {
    success: true,
    context: { uid, company_code, userData },
  };
}
