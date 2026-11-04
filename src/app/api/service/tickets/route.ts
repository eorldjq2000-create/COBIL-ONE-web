import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { createServiceTicket, getTicketList } from '@/services/service/ticketService';
import { ServiceTicketStatus } from '@/lib/service/types';
import { z } from 'zod';

const createTicketSchema = z.object({
  client_id: z.string().min(1, '거래처 ID는 필수입니다.'),
  client_name: z.string().optional(),
  item_id: z.string().min(1, '품목 ID는 필수입니다.'),
  item_name: z.string().optional(),
  serial: z.string().optional(),
  symptom: z.string().min(1, '증상은 필수입니다.'),
  photos: z.array(z.string()).optional(),
  mode: z.enum(['VISIT', 'CARRY_IN']).optional(),
  branch_uid: z.string().optional(),
  assignee_uid: z.string().optional(),
  assignee_name: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const searchParams = request.nextUrl.searchParams;
    const statusParam = searchParams.get('status') as ServiceTicketStatus | null;
    const rawBranch = typeof authResult.userData.branch_uid === 'string' ? authResult.userData.branch_uid : undefined;
    const branchUidParam = searchParams.get('branch_uid') || rawBranch;
    const searchParam = searchParams.get('search') || undefined;
    const limitParam = Number(searchParams.get('limit')) || 100;

    const adminDb = getAdminDb();
    const tickets = await getTicketList(adminDb, company_code, {
      status: statusParam || undefined,
      branch_uid: branchUidParam,
      search: searchParam,
      limit: limitParam,
    });

    return NextResponse.json({ success: true, tickets });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const json = await request.json();
    const parsed = createTicketSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', details: parsed.error.format() }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const userBranch = typeof authResult.userData.branch_uid === 'string' ? authResult.userData.branch_uid : undefined;
    const effectiveBranch = parsed.data.branch_uid || userBranch;

    const ticket = await createServiceTicket(
      adminDb,
      company_code,
      {
        ...parsed.data,
        branch_uid: effectiveBranch,
      },
      {
        uid: authResult.uid!,
        name: authResult.userData.user_name || authResult.userData.name,
      }
    );

    return NextResponse.json({ success: true, ticket }, { status: 201 });
  } catch (error: any) {
    return apiError(error);
  }
}
