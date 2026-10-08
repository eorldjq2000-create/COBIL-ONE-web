import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { isValidStrictDateString } from '@/lib/purchase/purchaseRequest.schema';
import { awardRfq } from '@/lib/purchase/rfqAward';

export const AwardRfqBodySchema = z
  .object({
    vendor_id: z.string().trim().min(1, '거래처 ID는 필수입니다.'),
    expected_date: z.string().refine(isValidStrictDateString, {
      message: '입고요청일은 올바른 YYYY-MM-DD 형식이어야 합니다.',
    }),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

type RouteContext = { params: Promise<{ id: string }> | { id: string } };

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.uid || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    const { id } = await context.params;
    const db = getAdminDb();

    const callerRole = userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    if (!isMasterOrAdmin) {
      const hasPerm = await checkWritePermission(uid, company_code, 'canManageWarehouse', db);
      if (!hasPerm) {
        return NextResponse.json({ error: '권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
      }
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = AwardRfqBodySchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: '요청 본문이 올바르지 않습니다.', details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const { vendor_id, expected_date, reason } = parseResult.data;
    const result = await awardRfq({
      db,
      cc: company_code,
      rfqId: id,
      vendorId: vendor_id,
      expectedDate: expected_date,
      reason,
      uid,
      userData,
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error: unknown) {
    return apiError(error, '낙찰 처리 중 오류가 발생했습니다.', 500);
  }
}
