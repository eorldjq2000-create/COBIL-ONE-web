import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { summarizeCardPurchases } from '@/services/finance/vat/cardSummaryService';

export const dynamic = 'force-dynamic';

const cardSummaryBodySchema = z
  .object({
    quarter: z.string().regex(/^\d{4}[-_]?Q[1-4]$/i, 'quarter must be YYYYQ[1-4]'),
  })
  .strict();

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status !== 200 ? auth.status : 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;
    const db = getAdminDb();
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, cc, 'canWriteFinance', db));
    if (!canWrite) {
      return NextResponse.json({ error: '재무 작성 권한이 없습니다.', code: 'FORBIDDEN' }, { status: 403 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = cardSummaryBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력 데이터 검증 실패', details: parsed.error.issues }, { status: 400 });
    }

    const quarter = parsed.data.quarter.toUpperCase();
    const result = await summarizeCardPurchases({
      db,
      company_code: cc,
      quarter,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (caught: unknown) {
    return apiError(caught);
  }
}
