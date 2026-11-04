import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { receiveSubcontractGoods } from '@/services/production/subcontract/receiveService';

const ReceiveSchema = z.object({
  dest_warehouse_id: z.string().optional(),
  good_qty: z.number().int().nonnegative('양품 입고 수량은 0 이상이어야 합니다.'),
  defect_qty: z.number().int().nonnegative('불량 수량은 0 이상이어야 합니다.').optional(),
  loss_by_material: z.record(z.string(), z.number().nonnegative()).optional(),
  request_qms_inspection: z.boolean().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    const entitlement = await checkModuleEntitlement(company_code, 'production', userData.role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: '생산 모듈 구독이 필요합니다.' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산 쓰기 권한이 없습니다.' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = ReceiveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || '입력값이 올바르지 않습니다.' }, { status: 400 });
    }

    const result = await receiveSubcontractGoods(
      adminDb,
      company_code,
      {
        order_id: id,
        dest_warehouse_id: parsed.data.dest_warehouse_id,
        good_qty: parsed.data.good_qty,
        defect_qty: parsed.data.defect_qty,
        loss_by_material: parsed.data.loss_by_material,
        request_qms_inspection: parsed.data.request_qms_inspection,
      },
      { uid, name: userData.name || userData.user_name, role: userData.role, userData }
    );

    return NextResponse.json({
      success: true,
      order: result.order,
      receipt: result.receipt,
      inspection_id: result.inspection_id || null,
      message: '가공품 입고 처리가 완료되었습니다.',
    }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
