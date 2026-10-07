export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { evaluateSupplierQuality, evaluateAllSuppliers } from '@/lib/qms/supplierQualityEngine';
import { qmsDenied } from '@/lib/qms/qmsPermission';

// GET /api/qms/sqm - 공급사 품질 평가 (SQM) 리포트 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'view'); if (d) return d; }

    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get('supplierId') || '';

    if (supplierId) {
      const report = await evaluateSupplierQuality({
        company_code,
        supplierId,
      });
      return NextResponse.json({ success: true, report });
    }

    const all = await evaluateAllSuppliers({ company_code });
    return NextResponse.json({ success: true, ...all });
  } catch (error: any) {
    const status = typeof error?.status === 'number' ? error.status : 500;
    return apiError(error, '서버 오류가 발생했습니다.', status);
  }
}
