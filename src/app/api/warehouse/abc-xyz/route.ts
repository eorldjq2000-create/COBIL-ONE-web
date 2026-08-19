export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { analyzeAbcXyz } from '@/lib/warehouse/abcXyzEngine';

// POST /api/warehouse/abc-xyz - ABC-XYZ 재고 분류 분석
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'scm', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { itemCode, itemName, unitPrice, monthlyDemands, leadTimeDays } = body;

    if (!itemCode || !itemName || unitPrice === undefined || !Array.isArray(monthlyDemands) || leadTimeDays === undefined) {
      return NextResponse.json(
        { error: '필수 필드(itemCode, itemName, unitPrice, monthlyDemands 배열, leadTimeDays)가 누락되었습니다.' },
        { status: 400 }
      );
    }

    const result = analyzeAbcXyz({
      itemCode,
      itemName,
      unitPrice: Number(unitPrice),
      monthlyDemands: monthlyDemands.map(Number),
      leadTimeDays: Number(leadTimeDays),
    });

    return NextResponse.json({ success: true, result });
  } catch (error: any) {
    return apiError(error);
  }
}
