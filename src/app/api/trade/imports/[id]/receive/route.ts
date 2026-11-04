import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { ReceiveImportSchema } from '@/lib/trade/imports/importSchemas';
import { receiveImportShipment } from '@/services/trade/imports/importReceiveService';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const role = userData.role || 'user';
    const isMasterOrAdmin = role === 'master' || role === 'admin';
    if (!isMasterOrAdmin) {
      const adminDb = getAdminDb();
      const hasWh = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
      if (!hasWh) {
        return NextResponse.json({ error: '입고 처리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
      }
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const parsed = ReceiveImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 입고 요청 데이터입니다.', details: parsed.error.issues }, { status: 400 });
    }

    const shipment = await receiveImportShipment(company_code, id, uid, parsed.data);
    return NextResponse.json({ success: true, shipment });
  } catch (error: unknown) {
    if ((error as any)?.code === 'INVALID_STATUS_TRANSITION') {
      return NextResponse.json({ error: '통관 완료 상태에서만 입고할 수 있습니다.', code: 'INVALID_STATUS_TRANSITION' }, { status: 400 });
    }
    return apiError(error, '수입 입고 처리 중 오류가 발생했습니다.', 500);
  }
}
