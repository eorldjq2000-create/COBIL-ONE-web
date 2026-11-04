import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { checkSerialWarranty } from '@/services/service/ticketService';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const searchParams = request.nextUrl.searchParams;
    const serial = searchParams.get('serial') || undefined;
    const itemId = searchParams.get('item_id') || undefined;

    if (!serial) {
      return NextResponse.json({ error: 'serial 파라미터가 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const result = await checkSerialWarranty(adminDb, company_code, serial, itemId);

    return NextResponse.json({
      success: true,
      serial,
      warranty: result.warranty,
      details: result.serialData,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
