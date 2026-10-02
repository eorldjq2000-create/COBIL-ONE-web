export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { checkCustomerCreditLimit } from '@/lib/sales/creditLimitGuard';

// POST /api/sales/credit-check - 거래처 신용한도 조회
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

    const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { customer_id, client_id, order_amount = 0 } = body;
    const targetClientId = client_id || customer_id;

    if (!targetClientId) {
      return NextResponse.json({ error: 'client_id는 필수 필드입니다.' }, { status: 400 });
    }

    const result = await checkCustomerCreditLimit({
      company_code: company_code,
      clientId: targetClientId,
      customerId: targetClientId,
      orderAmount: Number(order_amount || 0),
    });

    return NextResponse.json({ success: true, result });
  } catch (error: unknown) {
    return apiError(error);
  }
}
