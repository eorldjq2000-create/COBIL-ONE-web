import { NextResponse } from 'next/server';
import { ProductionOrderPayloadSchema } from '@/validators/scm.schema';
import { ProductionService } from '@/services/production.service';
import { getAuth } from 'firebase-admin/auth';
import { getAdminApp } from '@/lib/firebase-admin';

getAdminApp();

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await getAuth().verifyIdToken(token);
    const companyCode = decodedToken.companyCode;

    if (!companyCode) {
      return NextResponse.json({ error: 'Company code not found in token' }, { status: 403 });
    }

    const body = await req.json();
    const result = ProductionOrderPayloadSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const orderId = await ProductionService.createOrder(companyCode, result.data, decodedToken.uid);

    return NextResponse.json({ success: true, orderId });
  } catch (error: any) {
    console.error('API /trade/production-orders POST error:', error);
    if (error.message?.includes('Idempotency collision')) {
       return NextResponse.json({ error: 'Duplicate request blocked' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
