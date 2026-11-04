import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { createSubcontractOrder, listSubcontractOrders } from '@/services/production/subcontract/orderService';

const MaterialItemSchema = z.object({
  item_id: z.string().min(1, '자재 ID가 필요합니다.'),
  item_name: z.string().min(1, '자재명이 필요합니다.'),
  sku_code: z.string().min(1, '자재 SKU가 필요합니다.'),
  qty_per_unit: z.number().positive('단위 소요량은 0보다 커야 합니다.'),
});

const CreateOrderSchema = z.object({
  subcontractor_id: z.string().min(1, '외주처를 선택해주세요.'),
  subcontractor_name: z.string().min(1, '외주처명이 필요합니다.'),
  process_name: z.string().min(1, '공정명을 입력해주세요.'),
  item_id: z.string().min(1, '가공품을 선택해주세요.'),
  item_name: z.string().min(1, '가공품명이 필요합니다.'),
  sku_code: z.string().min(1, '가공품 SKU가 필요합니다.'),
  qty: z.number().int().positive('발주 수량은 1 이상의 정수여야 합니다.'),
  unit_price: z.number().nonnegative('가공 단가는 0 이상이어야 합니다.'),
  source_warehouse_id: z.string().min(1, '출발 창고를 선택해주세요.'),
  dest_warehouse_id: z.string().optional(),
  production_order_id: z.string().optional().nullable(),
  due_date: z.string().min(1, '납기일을 입력해주세요.'),
  materials: z.array(MaterialItemSchema).min(1, '최소 1개 이상의 사급 자재가 필요합니다.'),
});

export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const parsed = CreateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || '입력값이 올바르지 않습니다.' }, { status: 400 });
    }

    const order = await createSubcontractOrder(
      adminDb,
      company_code,
      parsed.data,
      { uid, name: userData.name || userData.user_name, rank: userData.rank, userData }
    );

    return NextResponse.json({ success: true, order }, { status: 201 });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    const adminDb = getAdminDb();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || undefined;

    const orders = await listSubcontractOrders(adminDb, company_code, status);
    return NextResponse.json({ success: true, orders }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
