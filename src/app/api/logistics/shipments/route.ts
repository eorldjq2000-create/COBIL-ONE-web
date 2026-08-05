import { NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { headers } from 'next/headers';
import { auth } from '@/lib/firebaseAdmin';

export async function POST(req: Request) {
  try {
    const authHeader = (await headers()).get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: '인증 헤더가 유효하지 않습니다.' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await auth.verifyIdToken(token);
    const uid = decodedToken.uid;
    const companyCode = decodedToken.company_code;

    if (!companyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 존재하지 않습니다.' }, { status: 403 });
    }

    const { salesOrderId, clientName, branchId, items, totalAmount } = await req.json();

    if (!salesOrderId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: '유효하지 않은 수주 출하 요청 데이터입니다.' }, { status: 400 });
    }

    const shipmentRef = db.collection('Companies').doc(companyCode).collection('Shipments').doc();
    const salesOrderRef = db.collection('Companies').doc(companyCode).collection('SalesOrders').doc(salesOrderId);

    await db.runTransaction(async (transaction) => {
      const salesOrderDoc = await transaction.get(salesOrderRef);
      if (!salesOrderDoc.exists) {
        throw new Error('해당 수주 건을 찾을 수 없습니다.');
      }

      const salesData = salesOrderDoc.data();
      if (salesData?.status === 'SHIPPED') {
        throw new Error('이미 출하 처리된 수주 건입니다.');
      }

      transaction.set(shipmentRef, {
        sales_order_id: salesOrderId,
        client_name: clientName || salesData?.client || '기타',
        branch_id: branchId || salesData?.branch_id || '본사',
        items,
        total_amount: totalAmount || salesData?.amount || 0,
        status: 'SHIPPED',
        shipped_at: new Date(),
        created_at: new Date(),
        created_by: uid,
      });

      transaction.update(salesOrderRef, {
        status: 'SHIPPED',
        shipped_at: new Date(),
        updated_at: new Date(),
      });
    });

    return NextResponse.json({ success: true, shipmentId: shipmentRef.id });
  } catch (error: any) {
    console.error('[Shipments API Error]:', error);
    return NextResponse.json({ error: error.message || '출하 처리 중 내부 오류가 발생했습니다.' }, { status: 500 });
  }
}
