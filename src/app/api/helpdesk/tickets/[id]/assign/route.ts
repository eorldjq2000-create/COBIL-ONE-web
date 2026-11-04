import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { assignTicket } from '@/services/helpdesk';
import { isHelpdeskOperator } from '@/lib/helpdesk/access';
import { z } from 'zod';

const assignSchema = z.object({
  assignee_uid: z.string().min(1, '담당자 UID는 필수입니다.'),
  assignee_name: z.string().min(1, '담당자 이름은 필수입니다.'),
  assignee_email: z.string().optional(),
  assignee_department: z.string().optional(),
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
    if (!isHelpdeskOperator(authResult.userData)) {
      return NextResponse.json({ error: '담당자 배정 권한이 없습니다.' }, { status: 403 });
    }

    const { id } = await params;
    const json = await request.json();
    const parsed = assignSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_INPUT', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const ticket = await assignTicket(
      adminDb,
      company_code,
      id,
      parsed.data,
      {
        uid: authResult.uid!,
        name: authResult.userData.user_name || authResult.userData.name,
      }
    );

    return NextResponse.json({ success: true, ticket });
  } catch (error: any) {
    return apiError(error);
  }
}
