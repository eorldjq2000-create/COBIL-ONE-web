import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { db } from '@/lib/firebaseAdmin';
import { checkWritePermission } from '@/utils/permissions';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { toKstDateString } from '@/lib/kst';
import { calculateLineAmount } from '@/lib/sales/orderAmounts';
import { docBranchUid } from '@/lib/branch/docBranch';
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

    const role = authResult.userData.role;
    if (role !== 'master' && role !== 'admin') {
      const hasPerm = await checkWritePermission(uid, company_code, 'canWriteSales', db);
      if (!hasPerm) {
        return NextResponse.json({ error: '수주를 만들 권한이 없습니다.' }, { status: 403 });
      }
    }

    const quotationRef = db.collection('Companies').doc(company_code).collection('Quotations').doc(id);
    const todayKst = toKstDateString();

    const result = await db.runTransaction(async (transaction: any) => {
      // 1. 견적 상태 확인을 트랜잭션 안에서 수행
      const quotationDoc = await transaction.get(quotationRef);

      if (!quotationDoc.exists) {
        const err = new Error('해당 견적서를 찾을 수 없습니다.');
        (err as any).status = 404;
        throw err;
      }

      const qData = quotationDoc.data()!;

      // 2. 이미 CONVERTED 또는 ACCEPTED+sales_order_id 상태이면 409
      if (qData.status === 'CONVERTED' || (qData.status === 'ACCEPTED' && qData.sales_order_id)) {
        const err = new Error('이미 수주로 전환된 견적서입니다.');
        (err as any).status = 409;
        (err as any).extra = { salesOrderId: qData.sales_order_id };
        throw err;
      }

      // 3. 반려(REJECTED)된 견적서는 전환 불가 (409)
      if (qData.status === 'REJECTED') {
        const err = new Error('반려된 견적서는 수주로 전환할 수 없습니다.');
        (err as any).status = 409;
        throw err;
      }

      // 4. 만료(EXPIRED 또는 valid_until < 오늘) 견적서는 전환 불가 (409)
      const isExpired = qData.status === 'EXPIRED' || (qData.valid_until && qData.valid_until < todayKst);
      if (isExpired) {
        const err = new Error('유효기간이 만료된 견적서입니다.');
        (err as any).status = 409;
        throw err;
      }

      // 5. 원자적 일련번호 채번 (DocCounters)
      const orderNo = await generateDocNumber({
        company_code,
        prefix: 'SO',
        transaction,
      });

      const salesOrdersRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc();

      const orderItems = (qData.items || []).map((item: any) => {
        const quantity = Number(item.qty ?? item.quantity) || 0;
        const price = Number(item.unit_price ?? item.price) || 0;
        const fallback = calculateLineAmount({ quantity: Math.max(1, quantity), unit_price: Math.max(0, price) });
        const supply_amount = Number(item.supply_amount) || fallback.supply_amount;
        const vat = Number(item.vat) || fallback.vat;
        const total_price = Number(item.total_amount ?? item.total_price) || (supply_amount + vat);
        return {
          item_id: item.item_id,
          item_name: item.item_name,
          spec: item.spec || '',
          quantity,
          price,
          supply_amount,
          vat,
          total_price,
          shipped_qty: 0,
          remaining_qty: quantity,
          price_source: 'QUOTATION',
          list_price: price,
        };
      });

      const salesOrderData = {
        order_number: orderNo,
        quotation_id: id,
        quotation_no: qData.quotation_no,
        client: qData.client_name,
        client_name: qData.client_name,
        client_id: qData.client_id || '',
        branch_id: qData.branch_id || '본사',
        amount: qData.total_amount,
        total_amount: qData.total_amount,
        supply_amount: qData.total_supply_amount || 0,
        vat: qData.total_vat || 0,
        schema_version: 2,
        status: 'PENDING',
        delivery_date: qData.valid_until || todayKst,
        items: orderItems,
        created_by: uid,
        created_at: new Date(),
        updated_at: new Date(),
        branch_uid: docBranchUid({ actor: authResult.userData, source: qData }),
      };

      // 6. 단일 트랜잭션 내에서 수주 생성 및 견적서 상태 'CONVERTED' 업데이트
      transaction.set(salesOrdersRef, salesOrderData);
      transaction.update(quotationRef, {
        status: 'CONVERTED',
        sales_order_id: salesOrdersRef.id,
        sales_order_no: orderNo,
        converted_at: new Date(),
        updated_at: new Date()
      });

      return {
        salesOrderId: salesOrdersRef.id,
        orderNumber: orderNo
      };
    });

    return NextResponse.json({
      success: true,
      salesOrderId: result.salesOrderId,
      orderNumber: result.orderNumber
    });
  } catch (error: any) {
    if (typeof error?.status === 'number' && error.status >= 400 && error.status < 500) {
      return NextResponse.json(
        { error: error.message, ...(error.extra || {}) },
        { status: error.status }
      );
    }
    return apiError(error, '수주 전환 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
