import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { getTicketById, transitionTicketStatus } from '@/services/helpdesk';
import { isHelpdeskOperator, sanitizeTicketForViewer } from '@/lib/helpdesk/access';
import { z } from 'zod';

const statusSchema = z.object({
  status: z.enum([
    'OPEN',
    'ASSIGNED',
    'IN_PROGRESS',
    'RESOLVED',
    'REOPENED',
    'CANCELLED',
  ]),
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
    const json = await request.json();
    const parsed = statusSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_INPUT', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    if (!isHelpdeskOperator(authResult.userData)) {
      const existing = await getTicketById(adminDb, company_code, id);
      if (!existing) {
        return NextResponse.json({ error: '티켓을 찾을 수 없습니다.' }, { status: 404 });
      }
      const isAssignee = existing.assignee?.uid === authResult.uid;
      const isRequesterAllowed =
        existing.requester?.uid === authResult.uid &&
        (parsed.data.status === 'REOPENED' || parsed.data.status === 'CANCELLED');
      if (!isAssignee && !isRequesterAllowed) {
        return NextResponse.json({ error: '티켓 상태 변경 권한이 없습니다.' }, { status: 403 });
      }
    }

    const ticket = await transitionTicketStatus(
      adminDb,
      company_code,
      id,
      parsed.data.status,
      parsed.data.note,
      {
        uid: authResult.uid!,
        name: authResult.userData.user_name || authResult.userData.name,
      }
    );

    return NextResponse.json({
      success: true,
      ticket: sanitizeTicketForViewer(ticket, authResult.uid!, authResult.userData),
    });
  } catch (error: any) {
    return apiError(error);
  }
}
