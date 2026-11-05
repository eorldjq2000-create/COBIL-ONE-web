import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { addTicketComment, getTicketById } from '@/services/helpdesk';
import { canAccessTicket, isHelpdeskOperator, sanitizeTicketForViewer } from '@/lib/helpdesk/access';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { z } from 'zod';

const commentSchema = z.object({
  content: z.string().min(1, '댓글 내용은 필수입니다.'),
  is_internal: z.boolean().optional(),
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
    const parsed = commentSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'INVALID_INPUT', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const switchOn = await readBranchSwitch(adminDb, company_code);
    const existing = await getTicketById(adminDb, company_code, id);
    if (!existing) {
      return NextResponse.json({ error: '티켓을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (!canAccessTicket(existing, authResult.uid!, authResult.userData, switchOn)) {
      return NextResponse.json({ error: '해당 티켓에 댓글을 작성할 권한이 없습니다.' }, { status: 403 });
    }
    const canWriteInternal = isHelpdeskOperator(authResult.userData) || existing.assignee?.uid === authResult.uid;
    if (parsed.data.is_internal && !canWriteInternal) {
      return NextResponse.json({ error: '내부 메모 작성 권한이 없습니다.' }, { status: 403 });
    }

    const ticket = await addTicketComment(
      adminDb,
      company_code,
      id,
      parsed.data.content,
      parsed.data.is_internal ?? false,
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
