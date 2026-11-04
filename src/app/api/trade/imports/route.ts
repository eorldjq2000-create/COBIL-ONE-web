import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { CreateImportShipmentSchema } from '@/lib/trade/imports/importSchemas';
import { createImportShipment, listImportShipments } from '@/services/trade/imports/importShipmentCrud';
import type { ImportShipmentStatus } from '@/lib/trade/imports/types';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') as ImportShipmentStatus | null;
    const supplier_id = searchParams.get('supplier_id') || undefined;

    const list = await listImportShipments(company_code, {
      status: status || undefined,
      supplier_id,
    });

    return NextResponse.json({ success: true, list });
  } catch (error: unknown) {
    return apiError(error, '수입 목록 조회 중 오류가 발생했습니다.', 500);
  }
}

export async function POST(req: NextRequest) {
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
        return NextResponse.json({ error: '수입 등록 권한이 없습니다.' }, { status: 403 });
      }
    }

    const body = await req.json().catch(() => ({}));
    const parsed = CreateImportShipmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 요청 데이터입니다.', details: parsed.error.issues }, { status: 400 });
    }

    const shipment = await createImportShipment(
      company_code,
      {
        ...parsed.data,
        branch_uid: userData.branch || null,
      },
      uid
    );

    return NextResponse.json({ success: true, shipment }, { status: 201 });
  } catch (error: unknown) {
    return apiError(error, '수입 건 등록 중 서버 오류가 발생했습니다.', 500);
  }
}
