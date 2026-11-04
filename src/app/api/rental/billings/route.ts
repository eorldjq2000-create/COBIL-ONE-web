import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { listRentalBillings } from '@/services/rental/rentalQueryService';
import { executeMonthlyBilling } from '@/services/rental/rentalBillingService';

const BillingSchema = z.object({
  contract_id: z.string().min(1, '계약 ID가 필요합니다.'),
  kind: z.enum(['RENTAL', 'LEASE']).default('RENTAL'),
  billing_month: z.string().regex(/^\d{4}-\d{2}$/, '청구월 형식(YYYY-MM)이 올바르지 않습니다.'),
  billing_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '청구일자 형식(YYYY-MM-DD)이 올바르지 않습니다.').optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다.' }, { status: auth.status || 401 });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const url = new URL(req.url);
    const contractId = url.searchParams.get('contract_id') || undefined;
    const billingMonth = url.searchParams.get('billing_month') || undefined;

    const switchOn = await readBranchSwitch(db, cc);
    const scope = branchScope(auth.userData, switchOn);

    const billings = await listRentalBillings(db, cc, {
      contractId,
      billingMonth,
      scope,
    });

    return NextResponse.json({ success: true, billings });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code || !auth.uid) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다.' }, { status: auth.status || 401 });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const role = auth.userData.role;

    const hasModule = await checkCompanyModules(cc, ['finance', 'core'], role);
    if (!hasModule) {
      return NextResponse.json({ error: '리스·렌탈 모듈 구독이 필요합니다.' }, { status: 403 });
    }

    const isMasterOrAdmin = role === 'master' || role === 'admin';
    let canWrite = isMasterOrAdmin;
    if (!canWrite) {
      const [pFin, pSales] = await Promise.all([
        checkWritePermission(auth.uid, cc, 'canWriteFinance', db).catch(() => false),
        checkWritePermission(auth.uid, cc, 'canWriteSales', db).catch(() => false),
      ]);
      canWrite = pFin || pSales;
    }

    if (!canWrite) {
      return NextResponse.json({ error: '청구 실행 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const parsed = BillingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 청구 요청 데이터입니다.' }, { status: 400 });
    }

    const record = await executeMonthlyBilling(db, cc, auth.uid, auth.userData, {
      contractId: parsed.data.contract_id,
      kind: parsed.data.kind,
      billingMonth: parsed.data.billing_month,
      billingDate: parsed.data.billing_date,
    });

    return NextResponse.json({ success: true, billing: record }, { status: 201 });
  } catch (error: any) {
    if (error && typeof error === 'object' && typeof error.status === 'number' && error.status < 500) {
      return NextResponse.json(
        { error: error.code || '요청 처리에 실패했습니다.', code: error.code },
        { status: error.status }
      );
    }
    return apiError(error);
  }
}
