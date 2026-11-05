import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { chargeServiceTicket } from '@/services/service/ticketService';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { z } from 'zod';

const chargeSchema = z.object({
  billing_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '청구 일자는 YYYY-MM-DD 형식이어야 합니다.').optional(),
  note: z.string().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse>;
export async function POST(
  request: NextRequest,
  context: { params: any }
): Promise<NextResponse>;
export async function POST(
  request: NextRequest,
  { params }: any
): Promise<NextResponse> {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const { id: ticketId } = await params;
    if (!ticketId) return NextResponse.json({ error: '티켓 ID가 필요합니다.' }, { status: 400 });

    const json = await request.json().catch(() => ({}));
    const parsed = chargeSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', details: parsed.error.format() }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const entitlement = await checkModuleEntitlement(company_code, 'finance', authResult.userData.role);

    try {
      const updated = await chargeServiceTicket(
        adminDb,
        company_code,
        ticketId,
        parsed.data,
        {
          uid: authResult.uid!,
          name: authResult.userData.user_name || authResult.userData.name,
          role: authResult.userData.role,
        },
        entitlement.allowed
      );

      return NextResponse.json({ success: true, ticket: updated });
    } catch (chargeErr: any) {
      if (chargeErr instanceof AccountingMonthLockedError || chargeErr?.code === 'ACCOUNTING_MONTH_LOCKED') {
        return NextResponse.json({ error: '해당 월의 회계 장부가 마감되어 청구할 수 없습니다.', code: 'MONTH_LOCKED' }, { status: 409 });
      }
      throw chargeErr;
    }
  } catch (error: any) {
    return apiError(error);
  }
}
