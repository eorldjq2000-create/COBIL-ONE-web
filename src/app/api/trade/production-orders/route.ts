import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { checkWritePermission } from '@/utils/permissions';
import { ProductionOrderPayloadSchema } from '@/validators/scm.schema';
import { ProductionService } from '@/services/production.service';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found in token' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(auth.uid, company_code, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const body = await req.json();
    const result = ProductionOrderPayloadSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const orderId = await ProductionService.createOrder(company_code, result.data, auth.uid);

    return NextResponse.json({ success: true, orderId });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Internal Server Error';
    console.error('API /trade/production-orders POST error:', error);
    if (errorMsg.includes('Idempotency collision')) {
      return NextResponse.json({ error: 'Duplicate request blocked' }, { status: 409 });
    }
    return apiError(error, '생산 오더 등록 중 서버 오류가 발생했습니다.', 500);
  }
}
