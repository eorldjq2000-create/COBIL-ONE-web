import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { executeProductionComplete } from './executeProductionComplete';
import { z } from 'zod';

const CompleteOrderSchema = z.object({
  orderId: z.string().min(1, '필수 파라미터가 누락되었습니다.'),
  company_code: z.string().optional(),
  good_qty: z.number().int().nonnegative().optional(),
  defect_qty: z.number().int().nonnegative().optional(),
  material_lots: z.array(z.any()).optional(),
  product_lots: z.array(z.any()).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUid = authResult.uid;
    const verifiedUserData = authResult.userData;
    const userCompanyCode = verifiedUserData.company_code;

    const idempotencyKey = request.headers.get("Idempotency-Key");
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Idempotency-Key header is required for this transaction" }, { status: 400 });
    }

    const body = await request.json();
    const parseResult = CompleteOrderSchema.safeParse(body);
    if (!parseResult.success) {
      const issue = parseResult.error.issues[0];
      return NextResponse.json({ error: issue?.message || 'Invalid parameters' }, { status: 400 });
    }

    const { orderId, company_code, good_qty, defect_qty, material_lots, product_lots } = parseResult.data;
    const targetCompanyCode = company_code || userCompanyCode;

    if (userCompanyCode !== targetCompanyCode) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 생산 오더 처리 권한이 없습니다.' }, { status: 403 });
    }

    const db = getAdminDb();
    const canWrite = await checkWritePermission(verifiedUid, targetCompanyCode, 'canWriteProduction', db);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    // 1. 오더 정보 조회
    const companyRef = db.collection('Companies').doc(targetCompanyCode);
    const orderRef = companyRef.collection('ProductionOrders').doc(orderId);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      return NextResponse.json({ error: '해당 생산지시를 찾을 수 없습니다.' }, { status: 404 });
    }

    const orderData = orderSnap.data();
    if (!orderData) throw new Error('Data not found');

    if (orderData.status === 'COMPLETED') {
      return NextResponse.json({ error: '이미 생산이 완료된 지시입니다.' }, { status: 409 });
    }

    const whId = orderData.warehouse_id;
    if (!whId) {
      return NextResponse.json({ error: '창고가 지정되지 않은 생산지시입니다.' }, { status: 400 });
    }

    // 트랜잭션 실행
    let prodResult: any;
    try {
      prodResult = await executeProductionComplete({
        db, targetCompanyCode, orderId, idempotencyKey, orderData, whId, verifiedUid,
        good_qty, defect_qty, material_lots, product_lots, actorRole: verifiedUserData.role || 'staff',
      });
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Server error';
      if (errorMsg === "ALREADY_PROCESSED") {
        return NextResponse.json({ success: true, message: 'Already processed' }, { status: 200 });
      }
      if (errorMsg === "ALREADY_COMPLETED") {
        return NextResponse.json({ error: '이미 생산이 완료된 지시입니다.' }, { status: 409 });
      }
      if (errorMsg.startsWith("VALIDATION_ERROR:")) {
        return NextResponse.json({ error: errorMsg.replace("VALIDATION_ERROR: ", "") }, { status: 400 });
      }
      throw err;
    }

    const extra = {
      ...(prodResult?.lots_created ? { lots_created: prodResult.lots_created } : {}),
      ...(prodResult?.lot_unassigned_inbound ? { lot_unassigned_inbound: true } : {}),
    };
    return NextResponse.json({ success: true, message: '생산 처리가 성공적으로 완료되었습니다.', ...extra }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
