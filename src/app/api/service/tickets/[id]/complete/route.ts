import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { completeServiceTicket } from '@/services/service/ticketService';
import { z } from 'zod';

const completeSchema = z.object({
  labor_minutes: z.number().int().nonnegative('공임 시간(분)은 0 이상의 정수여야 합니다.'),
  labor_rate: z.number().int().nonnegative('시간당 공임 단가는 0 이상의 정수여야 합니다.').optional(),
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
    const parsed = completeSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', details: parsed.error.format() }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const updated = await completeServiceTicket(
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
