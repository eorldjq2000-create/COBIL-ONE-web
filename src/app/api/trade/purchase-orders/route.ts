import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { PurchaseOrderPayloadSchema } from '@/validators/scm.schema';
import { PurchaseService } from '@/services/purchase.service';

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
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
