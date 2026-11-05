import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { addTicketParts } from '@/services/service/ticketService';
import { z } from 'zod';

const partsSchema = z.object({
  warehouse_id: z.string().min(1, '창고 ID는 필수입니다.'),
  parts: z
    .array(
      z.object({
        item_id: z.string().min(1, '부품 ID는 필수입니다.'),
        item_name: z.string().optional(),
        qty: z.number().int().positive('수량은 1 이상의 정수여야 합니다.'),
        unit_price: z.number().nonnegative('단가는 0 이상이어야 합니다.'),
      })
    )
    .min(1, '부품을 최소 1개 이상 등록해야 합니다.'),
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
    const parsed = partsSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', details: parsed.error.format() }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const updated = await addTicketParts(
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
