import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { CustomsDeclarationSchema } from '@/lib/trade/imports/importSchemas';
import { recordCustomsDeclaration } from '@/services/trade/imports/importCustomsService';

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
      const hasSales = await checkWritePermission(uid, company_code, 'canWriteSales', adminDb);
      const hasWh = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
      if (!hasSales && !hasWh) {
        return NextResponse.json({ error: '통관 등록 권한이 없습니다.' }, { status: 403 });
      }
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const parsed = CustomsDeclarationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 통관 데이터입니다.', details: parsed.error.issues }, { status: 400 });
    }

    const shipment = await recordCustomsDeclaration(company_code, id, parsed.data);
    return NextResponse.json({ success: true, shipment });
  } catch (error: unknown) {
    if ((error as any)?.code === 'INVALID_STATUS_TRANSITION') {
      return NextResponse.json({ error: '통관 상태로 변경할 수 없는 상태입니다.', code: 'INVALID_STATUS_TRANSITION' }, { status: 400 });
    }
    return apiError(error, '통관 정보 등록 중 오류가 발생했습니다.', 500);
  }
}
