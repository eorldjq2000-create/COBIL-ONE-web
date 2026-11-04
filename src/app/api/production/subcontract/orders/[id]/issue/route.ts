import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { issueSubcontractMaterials } from '@/services/production/subcontract/issueService';

const IssueSchema = z.object({
  source_warehouse_id: z.string().optional(),
  items: z.array(
    z.object({
      item_id: z.string().min(1, '자재 ID가 필요합니다.'),
      qty: z.number().positive('출고 수량은 0보다 커야 합니다.'),
      lots: z.array(z.any()).optional(),
    })
  ).min(1, '출고할 자재 항목이 필요합니다.'),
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
    const parsed = IssueSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || '입력값이 올바르지 않습니다.' }, { status: 400 });
    }

    const order = await issueSubcontractMaterials(
      adminDb,
      company_code,
      {
        order_id: id,
        source_warehouse_id: parsed.data.source_warehouse_id,
        items: parsed.data.items,
      },
      { uid, role: userData.role, userData }
    );

    return NextResponse.json({ success: true, order, message: '사급 자재 출고가 완료되었습니다.' }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
