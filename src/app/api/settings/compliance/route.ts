import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { complianceRegistry } from '@/lib/compliance/ValidationRegistry';
import { OvertimePremiumRule } from '@/lib/compliance/rules/OvertimePremiumRule';
import { GdprRetentionRule } from '@/lib/compliance/rules/GdprRetentionRule';

// 규칙 등록
complianceRegistry.register(OvertimePremiumRule);
complianceRegistry.register(GdprRetentionRule);

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const body = await req.json();
    const { tenantSettings, companyPolicies } = body;

    if (!tenantSettings) {
      return NextResponse.json({ error: 'tenantSettings is required' }, { status: 400 });
    }

    // 모든 규칙 검증
    const validationResults = complianceRegistry.validateAll(tenantSettings, companyPolicies || {});

    // HARD_BLOCK이 하나라도 있는지 확인
    const hasHardBlock = Object.values(validationResults).some(result => result.level === 'HARD_BLOCK');

    if (hasHardBlock) {
      return NextResponse.json({ 
        status: 'BLOCKED', 
        message: '하나 이상의 법정 의무 기준을 위반하여 검증이 차단되었습니다.',
        results: validationResults 
      }, { status: 403 });
    }

    // Soft Warn이 있는지 확인
    const hasSoftWarn = Object.values(validationResults).some(result => result.level === 'SOFT_WARN');

    if (hasSoftWarn) {
      return NextResponse.json({ 
        status: 'WARNING', 
        message: '규제 기준은 충족하나, 사내 취업규칙과 불일치하는 항목이 발견되었습니다. 추가 승인이 필요할 수 있습니다.',
        results: validationResults 
      }, { status: 200 });
    }

    // 통과
    // 실제로는 여기서 DB(Firestore)에 테넌트 설정을 저장하는 로직이 들어갑니다.
    return NextResponse.json({ 
      status: 'SUCCESS', 
      message: '모든 규제 검증을 통과했습니다. (검증 전용 — 설정은 저장되지 않습니다)',
      results: validationResults 
    }, { status: 200 });

  } catch (error: any) {
    return apiError(error);
  }
}
