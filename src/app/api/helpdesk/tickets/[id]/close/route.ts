import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { closeTicket, getTicketById } from '@/services/helpdesk';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { isHelpdeskOperator, sanitizeTicketForViewer } from '@/lib/helpdesk/access';
import { z } from 'zod';

const closeSchema = z.object({
  satisfaction: z
    .object({
      rating: z.number().min(1).max(5),
      feedback: z.string().optional(),
    })
    .optional(),
  cost_items: z
    .array(
      z.object({
        description: z.string().min(1),
        amount: z.number().min(0),
        account_code: z.string().optional(),
      })
    )
    .optional(),
  billing_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  note: z.string().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const { id } = await params;
    const json = await request.json().catch(() => ({}));
    const parsed = closeSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_INPUT', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const isOperator = isHelpdeskOperator(authResult.userData);
    const hasCosts = Array.isArray(parsed.data.cost_items) && parsed.data.cost_items.some((item) => item.amount > 0);
    if (hasCosts && !isOperator) {
      return NextResponse.json(
        { error: '비용 정산이 포함된 티켓 종결은 관리자 권한이 필요합니다.' },
        { status: 403 }
      );
    }
    if (!isOperator) {
      const existing = await getTicketById(adminDb, company_code, id);
      if (!existing) {
        return NextResponse.json({ error: '티켓을 찾을 수 없습니다.' }, { status: 404 });
      }
      if (existing.status === 'CLOSED') {
        return NextResponse.json(
          { error: '이미 종결된 티켓입니다.', code: 'ALREADY_CLOSED' },
          { status: 409 }
        );
      }
      if (existing.requester?.uid !== authResult.uid && existing.assignee?.uid !== authResult.uid) {
        return NextResponse.json({ error: '해당 티켓을 종결할 권한이 없습니다.' }, { status: 403 });
      }
    }

    const entitlement = await checkModuleEntitlement(
      company_code,
      'finance',
      authResult.userData.role
    );

    try {
      const ticket = await closeTicket(
        adminDb,
        company_code,
        id,
        parsed.data,
        {
          uid: authResult.uid!,
          name: authResult.userData.user_name || authResult.userData.name,
        },
        entitlement.allowed
      );

      return NextResponse.json({
        success: true,
        ticket: sanitizeTicketForViewer(ticket, authResult.uid!, authResult.userData),
      });
    } catch (chargeErr: any) {
      if (
        chargeErr instanceof AccountingMonthLockedError ||
        chargeErr?.code === 'ACCOUNTING_MONTH_LOCKED'
      ) {
        return NextResponse.json(
          {
            error: '해당 월의 회계 장부가 마감되어 처리할 수 없습니다.',
            code: 'MONTH_LOCKED',
          },
          { status: 409 }
        );
      }
      if (chargeErr?.code === 'ALREADY_CLOSED' || chargeErr?.status === 409) {
        return NextResponse.json(
          {
            error: chargeErr.message || '이미 종결된 티켓입니다.',
            code: 'ALREADY_CLOSED',
          },
          { status: 409 }
        );
      }
      throw chargeErr;
    }
  } catch (error: any) {
    return apiError(error);
  }
}
