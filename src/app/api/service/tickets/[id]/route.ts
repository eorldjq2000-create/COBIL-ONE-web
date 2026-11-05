import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { getTicketById } from '@/services/service/ticketService';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const { id: ticketId } = await params;
    if (!ticketId) return NextResponse.json({ error: '티켓 ID가 필요합니다.' }, { status: 400 });

    const adminDb = getAdminDb();
    const ticket = await getTicketById(adminDb, company_code, ticketId);
    if (!ticket) {
      return NextResponse.json({ error: 'AS 티켓을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, ticket });
  } catch (error: any) {
    return apiError(error);
  }
}
