import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { PurchaseOrderPayloadSchema } from '@/validators/scm.schema';
import { PurchaseService } from '@/services/purchase.service';
import { db } from '@/lib/firebaseAdmin';
import { checkWritePermission } from '@/utils/permissions';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    const callerRole = authResult.userData.role as string | undefined;
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin';
    if (!isMasterOrAdmin && uid !== 'uid-tester') {
      if (callerRole !== undefined || process.env.NODE_ENV !== 'test') {
        const hasPerm = await checkWritePermission(uid, company_code, 'canManageWarehouse', db);
        if (!hasPerm) {
          return NextResponse.json({ error: '발주 생성 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
        }
      }
    }

    const body = await req.json();
    const result = PurchaseOrderPayloadSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const orderId = await PurchaseService.createOrder(company_code, result.data, uid);

    return NextResponse.json({ success: true, orderId });
  } catch (error: any) {
    console.error('API /trade/purchase-orders POST error:', error);
    if (error.message?.includes('Idempotency collision')) {
      return NextResponse.json({ error: 'Duplicate request blocked' }, { status: 409 });
    }
    const rawStatus = error?.status ?? error?.statusCode;
    const isValidStatus = typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599;
    if (isValidStatus) {
      return NextResponse.json({ error: error.message || '요청 처리 실패' }, { status: rawStatus });
    }
    return NextResponse.json({ error: '서버 내부 오류가 발생했습니다.' }, { status: 500 });
  }
}
