import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { getTicketById } from '@/services/helpdesk';
import { canAccessTicket, sanitizeTicketForViewer } from '@/lib/helpdesk/access';
import { readBranchSwitch } from '@/lib/branch/serverScope';

export async function GET(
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
    const adminDb = getAdminDb();
    const ticket = await getTicketById(adminDb, company_code, id);

    if (!ticket) {
      return NextResponse.json(
        { error: '티켓을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    const switchOn = await readBranchSwitch(adminDb, company_code);
    if (!canAccessTicket(ticket, authResult.uid!, authResult.userData, switchOn)) {
      return NextResponse.json(
        { error: '해당 티켓에 접근할 권한이 없습니다.' },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      ticket: sanitizeTicketForViewer(ticket, authResult.uid!, authResult.userData),
    });
  } catch (error: any) {
    return apiError(error);
  }
}
