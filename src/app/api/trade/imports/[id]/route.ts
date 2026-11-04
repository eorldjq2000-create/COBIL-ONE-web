import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { UpdateShipmentDetailsSchema } from '@/lib/trade/imports/importSchemas';
import { getImportShipment, updateShipmentDetails } from '@/services/trade/imports/importShipmentCrud';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const { id } = await params;
    const shipment = await getImportShipment(company_code, id);
    if (!shipment) {
      return NextResponse.json({ error: '수입 건을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, shipment });
  } catch (error: unknown) {
    return apiError(error, '수입 상세 조회 중 오류가 발생했습니다.', 500);
  }
}

export async function PATCH(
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
      const hasSales = await checkWritePermission(uid, company_code, 'canWriteSales', adminDb);
      const hasWh = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
      if (!hasSales && !hasWh) {
        return NextResponse.json({ error: '수입 수정 권한이 없습니다.' }, { status: 403 });
      }
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const parsed = UpdateShipmentDetailsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 요청 데이터입니다.', details: parsed.error.issues }, { status: 400 });
    }

    const updated = await updateShipmentDetails(company_code, id, parsed.data);
    return NextResponse.json({ success: true, shipment: updated });
  } catch (error: unknown) {
    if ((error as any)?.code === 'INVALID_STATUS_TRANSITION') {
      return NextResponse.json({ error: '유효하지 않은 상태 전이입니다.', code: 'INVALID_STATUS_TRANSITION' }, { status: 400 });
    }
    return apiError(error, '수입 정보 수정 중 오류가 발생했습니다.', 500);
  }
}
