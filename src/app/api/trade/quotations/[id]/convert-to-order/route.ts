import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { db } from '@/lib/firebaseAdmin';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    const uid = authResult.uid;
    const { id } = await params;

    const quotationRef = db.collection('Companies').doc(company_code).collection('Quotations').doc(id);
    const quotationDoc = await quotationRef.get();

    if (!quotationDoc.exists) {
      return NextResponse.json({ error: '해당 견적서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const qData = quotationDoc.data()!;
    if (qData.status === 'ACCEPTED' && qData.sales_order_id) {
      return NextResponse.json({ error: '이미 수주로 전환된 견적서입니다.', salesOrderId: qData.sales_order_id }, { status: 409 });
    }

    const salesOrdersRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc();
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const orderNo = `SO-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;

    const orderItems = (qData.items || []).map((item: any) => ({
      item_id: item.item_id,
      item_name: item.item_name,
      spec: item.spec || '',
      quantity: Number(item.qty) || 0,
      price: Number(item.unit_price) || 0,
      total_price: Number(item.total_amount) || 0,
      shipped_qty: 0,
      remaining_qty: Number(item.qty) || 0
    }));

    const salesOrderData = {
      order_number: orderNo,
      quotation_id: id,
      quotation_no: qData.quotation_no,
      client: qData.client_name,
      client_id: qData.client_id || '',
      branch_id: qData.branch_id || '본사',
      amount: qData.total_amount,
      supply_amount: qData.total_supply_amount || 0,
      vat: qData.total_vat || 0,
      status: 'PENDING',
      delivery_date: qData.valid_until || new Date().toISOString().slice(0, 10),
      items: orderItems,
      created_by: uid,
      created_at: new Date(),
      updated_at: new Date()
    };

    await db.runTransaction(async (transaction: any) => {
      transaction.set(salesOrdersRef, salesOrderData);
      transaction.update(quotationRef, {
        status: 'ACCEPTED',
        sales_order_id: salesOrdersRef.id,
        sales_order_no: orderNo,
        updated_at: new Date()
      });
    });

    return NextResponse.json({
      success: true,
      salesOrderId: salesOrdersRef.id,
      orderNumber: orderNo
    });
  } catch (error: any) {
    return apiError(error);
  }
}
