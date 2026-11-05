import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { assignServiceTicket } from '@/services/service/ticketService';
import { z } from 'zod';

const assignSchema = z.object({
  assignee_uid: z.string().min(1, '담당자 UID는 필수입니다.'),
  assignee_name: z.string().optional(),
  mode: z.enum(['VISIT', 'CARRY_IN']).optional(),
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

    const json = await request.json();
    const parsed = assignSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', details: parsed.error.format() }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const updated = await assignServiceTicket(
      adminDb,
      company_code,
      ticketId,
      parsed.data,
      {
        uid: authResult.uid!,
        name: authResult.userData.user_name || authResult.userData.name,
      }
    );

    return NextResponse.json({ success: true, ticket: updated });
  } catch (error: any) {
    return apiError(error);
  }
}
