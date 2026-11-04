import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { transitionRentalContract } from '@/services/rental/rentalTransitionService';

const TransitionSchema = z.object({
  kind: z.enum(['RENTAL', 'LEASE']).default('RENTAL'),
  new_status: z.enum(['DRAFT', 'ACTIVE', 'RETURN_REQUESTED', 'RETURNED', 'TERMINATED']),
  note: z.string().optional(),
  settlement_notes: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code || !auth.uid) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다.' }, { status: auth.status || 401 });
    }

    const { id } = await params;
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
      return NextResponse.json({ error: '상태 변경 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const parsed = TransitionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 상태 전이 요청입니다.' }, { status: 400 });
    }

    const updated = await transitionRentalContract(db, cc, auth.uid, auth.userData, {
      contractId: id,
      kind: parsed.data.kind,
      newStatus: parsed.data.new_status,
      note: parsed.data.note,
      settlementNotes: parsed.data.settlement_notes,
    });

    return NextResponse.json({ success: true, contract: updated });
  } catch (error: unknown) {
    return apiError(error);
  }
}
