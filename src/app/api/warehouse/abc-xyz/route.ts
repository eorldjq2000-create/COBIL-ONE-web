export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { analyzeAbcXyz } from '@/lib/warehouse/abcXyzEngine';
import { checkRateLimit } from '@/lib/rateLimit';
import { getAbcXyzSummary } from './abcXyzSummary';

// GET /api/warehouse/abc-xyz - 최근 12개월 출고 기반 ABC-XYZ 집계 분석
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult && authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status || 401 });
    }
    if (!authResult.uid || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const { company_code, role } = authResult.userData;

    const entitlement = await checkModuleEntitlement(company_code, 'scm', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    // 레이트리밋: abcxyz:${company_code} 하루 20회(86400초)
    const rateLimitRes = await checkRateLimit(`abcxyz:${company_code}`, 20, 86400);
    if (!rateLimitRes.success) {
      return NextResponse.json(
        { error: '오늘 분석 횟수를 모두 사용했습니다.' },
        { status: 429 }
      );
    }

    const summary = await getAbcXyzSummary(company_code);
    return NextResponse.json({ success: true, ...summary });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/warehouse/abc-xyz - ABC-XYZ 재고 분류 분석
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult && authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status || 401 });
    }
    if (!authResult.uid || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const { company_code, role } = authResult.userData;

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
