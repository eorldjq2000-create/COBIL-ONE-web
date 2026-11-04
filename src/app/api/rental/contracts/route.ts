import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { listRentalContracts } from '@/services/rental/rentalQueryService';
import { createRentalContract } from '@/services/rental/rentalWriteService';

const CreateContractSchema = z.object({
  kind: z.enum(['RENTAL', 'LEASE']).default('RENTAL'),
  asset_id: z.string().min(1, '자산 ID가 필요합니다.'),
  asset_name: z.string().min(1, '자산명이 필요합니다.'),
  client_id: z.string().min(1, '거래처 ID가 필요합니다.'),
  client_name: z.string().min(1, '거래처명이 필요합니다.'),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '시작일 형식(YYYY-MM-DD)이 올바르지 않습니다.'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '종료일 형식(YYYY-MM-DD)이 올바르지 않습니다.'),
  monthly_fee: z.number().int().nonnegative('월 대여료는 0원 이상이어야 합니다.'),
  deposit: z.number().int().nonnegative('보증금은 0원 이상이어야 합니다.').default(0),
  billing_day: z.number().int().min(1).max(31).default(25),
  contract_type: z.enum(['SimpleRent', 'PeriodicRent', 'FinancialLease']).optional(),
  notes: z.string().optional(),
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
    const kind = (url.searchParams.get('kind') as 'RENTAL' | 'LEASE') || 'RENTAL';
    const status = url.searchParams.get('status') as any;
    const search = url.searchParams.get('search') || undefined;

    const switchOn = await readBranchSwitch(db, cc);
    const scope = branchScope(auth.userData, switchOn);

    const contracts = await listRentalContracts(db, cc, {
      kind,
      status: status || undefined,
      search,
      scope,
    });

    return NextResponse.json({ success: true, contracts });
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
      return NextResponse.json({ error: '렌탈 계약 등록 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const parsed = CreateContractSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 계약 데이터입니다.' }, { status: 400 });
    }

    if (parsed.data.start_date > parsed.data.end_date) {
      return NextResponse.json({ error: '시작일은 종료일보다 이전이어야 합니다.' }, { status: 400 });
    }

    const created = await createRentalContract(db, cc, auth.uid, auth.userData, parsed.data);
    return NextResponse.json({ success: true, contract: created }, { status: 201 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
