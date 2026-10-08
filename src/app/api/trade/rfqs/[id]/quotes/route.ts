import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { submitQuote, RfqError } from '@/services/purchase/rfqService';
import { SubmitQuoteInputSchema } from '@/lib/purchase/rfq.schema';

type RouteContext = { params: Promise<{ id: string }> | { id: string } };

export async function PUT(req: NextRequest, context: RouteContext) {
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
    const parseResult = SubmitQuoteInputSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: '요청 본문이 올바르지 않습니다.', details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const quote = await submitQuote({
      db,
      company_code,
      rfq_id: id,
      payload: parseResult.data,
      uid,
    });

    return NextResponse.json({
      success: true,
      quote,
    });
  } catch (error: any) {
    const status = error instanceof RfqError ? error.status : (typeof error?.status === 'number' ? error.status : 500);
    return apiError(error, '견적 저장 중 오류가 발생했습니다.', status);
  }
}
