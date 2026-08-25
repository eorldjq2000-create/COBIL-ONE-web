import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const company_code = authResult.userData.company_code;
    const branch = authResult.userData.branch;
    const isHQ = !branch || branch === '본사' || authResult.userData.role === 'HQ' || authResult.userData.role === 'admin';

    let q = db.collection('Companies').doc(company_code).collection('Shipments').orderBy('created_at', 'desc').limit(100);
    if (!isHQ && branch) {
      q = db.collection('Companies').doc(company_code).collection('Shipments').where('branch_id', '==', branch).orderBy('created_at', 'desc').limit(100) as any;
    }

    const snap = await q.get();
    const shipments = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));

    return NextResponse.json({ success: true, shipments });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const uid = authResult.uid;
    const userCompanyCode = authResult.userData.company_code;
    const userBranch = authResult.userData.branch || '본사';

    const {
      salesOrderId,
      clientName,
      branchId,
      warehouseId,
      trackingNumber,
      carrierName,
      items,
      memo
    } = await req.json();

    if (!salesOrderId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: '유효하지 않은 수주 출하 요청 데이터입니다.' }, { status: 400 });
    }

    const shipmentRef = db.collection('Companies').doc(userCompanyCode).collection('Shipments').doc();
    const salesOrderRef = db.collection('Companies').doc(userCompanyCode).collection('SalesOrders').doc(salesOrderId);
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const shipmentNo = `SH-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;

    let calculatedShipmentAmount = 0;

    await db.runTransaction(async (transaction: any) => {
      const salesOrderDoc = await transaction.get(salesOrderRef);
      if (!salesOrderDoc.exists) {
        throw new Error('해당 수주 건을 찾을 수 없습니다.');
      }

      const salesData = salesOrderDoc.data()!;
      if (salesData.status === 'SHIPPED') {
        throw new Error('이미 전량 출하 완료된 수주 건입니다.');
      }

      const currentOrderItems = salesData.items || [];
      const updatedOrderItems = currentOrderItems.map((orderItem: any) => {
        const shipRequest = items.find((it: any) => it.item_id === orderItem.item_id || it.item_name === orderItem.item_name);
        const shipQty = shipRequest ? Number(shipRequest.qty) || 0 : 0;

        const previouslyShipped = Number(orderItem.shipped_qty) || 0;
        const totalOrdered = Number(orderItem.quantity) || 0;
        const remaining = totalOrdered - previouslyShipped;

        if (shipQty > remaining) {
          throw new Error(`[${orderItem.item_name}] 출하 요청 수량(${shipQty}개)이 잔여 주문 수량(${remaining}개)을 초과했습니다.`);
        }

        const newShippedQty = previouslyShipped + shipQty;
        const newRemainingQty = totalOrdered - newShippedQty;

        if (shipQty > 0) {
          const itemPrice = Number(orderItem.price) || 0;
          calculatedShipmentAmount += shipQty * itemPrice;
        }

        return {
          ...orderItem,
          shipped_qty: newShippedQty,
          remaining_qty: newRemainingQty
        };
      });

      const isFullyShipped = updatedOrderItems.every((it: any) => it.remaining_qty === 0);

      const shipmentItems = items.map((it: any) => ({
        item_id: it.item_id,
        item_name: it.item_name,
        spec: it.spec || '',
        qty: Number(it.qty) || 0,
        unit_price: Number(it.unit_price) || 0,
        total_price: (Number(it.qty) || 0) * (Number(it.unit_price) || 0)
      }));

      transaction.set(shipmentRef, {
        shipment_no: shipmentNo,
        sales_order_id: salesOrderId,
        sales_order_no: salesData.order_number || '',
        client_name: clientName || salesData.client || '기타',
        branch_id: branchId || salesData.branch_id || userBranch,
        warehouse_id: warehouseId || '기본창고',
        carrier_name: carrierName || '',
        tracking_number: trackingNumber || '',
        items: shipmentItems,
        total_amount: calculatedShipmentAmount,
        status: isFullyShipped ? 'SHIPPED' : 'PARTIAL_SHIPPED',
        memo: memo || '',
        shipped_at: new Date(),
        created_at: new Date(),
        created_by: uid,
      });

      transaction.update(salesOrderRef, {
        items: updatedOrderItems,
        status: isFullyShipped ? 'SHIPPED' : 'PARTIAL_SHIPPED',
        shipped_at: new Date(),
        updated_at: new Date(),
      });
    });

    return NextResponse.json({ success: true, shipmentId: shipmentRef.id, shipmentNo });
  } catch (error: any) {
    return apiError(error);
  }
}
