import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { NotificationTriggerService } from './notification-trigger.service';
import { v4 as uuidv4 } from 'uuid';

export class ScmPipelineService {
  /**
   * 수주 승인 파이프라인 (재고 검증 및 자동 발주 연계)
   */
  static async approveSalesOrder(company_code: string, orderId: string, uid: string) {
    const db = getFirestore();
    const orderRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc(orderId);
    const idLogRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(`approve_${orderId}`);

    return await db.runTransaction(async (transaction) => {
      const idLogDoc = await transaction.get(idLogRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Already approved');
      }

      const orderDoc = await transaction.get(orderRef);
      if (!orderDoc.exists) throw new Error('Order not found');
      const orderData = orderDoc.data();

      // Get Order Items
      const itemsSnapshot = await transaction.get(orderRef.collection('Items'));
      const orderItems = itemsSnapshot.docs.map(d => ({ id: d.id, ...(d.data() as any) }));

      // Gather item IDs to check stock
      const itemIds = orderItems.map(i => i.item_id);
      const masterItemsSnap = await transaction.get(
        db.collection('Companies').doc(company_code).collection('Master_Items').where('__name__', 'in', itemIds)
      );

      const masterItems = new Map<string, any>();
      masterItemsSnap.forEach(doc => masterItems.set(doc.id, doc.data()));

      let isStockShortage = false;
      const purchaseOrderItems: Record<string, any[]> = {}; // Group by vendor_id

      for (const orderItem of orderItems) {
        const masterItem = masterItems.get(orderItem.item_id);
        const availableStock = masterItem?.available_stock || 0;
        const requiredQty = orderItem.quantity || 0;

        if (availableStock < requiredQty) {
          isStockShortage = true;
          const shortageQty = requiredQty - availableStock;
          const vendorId = masterItem?.preferred_vendor_id || 'UNKNOWN_VENDOR';
          
          if (!purchaseOrderItems[vendorId]) purchaseOrderItems[vendorId] = [];
          
          purchaseOrderItems[vendorId].push({
            item_id: orderItem.item_id,
            item_name: orderItem.item_name || masterItem?.name,
            quantity: shortageQty, // 발주는 부족한 수량만큼만
            price: masterItem?.purchase_price || 0,
            total_price: (masterItem?.purchase_price || 0) * shortageQty
          });
        } else {
           // 재고 충분 시 트랜잭션 내에서 즉시 차감 (출하 대기 상태이므로 가용 재고 홀드)
           const masterItemRef = db.collection('Companies').doc(company_code).collection('Master_Items').doc(orderItem.item_id);
           transaction.update(masterItemRef, {
             available_stock: FieldValue.increment(-requiredQty)
           });
        }
      }

      // 상태 업데이트 및 분기
      const newStatus = isStockShortage ? 'WAITING_PURCHASE' : 'WAITING_SHIPMENT';
      transaction.update(orderRef, {
        status: newStatus,
        updated_at: FieldValue.serverTimestamp(),
        updated_by: uid
      });

      // 발주서 자동 생성 로직
      if (isStockShortage) {
        for (const [vendorId, items] of Object.entries(purchaseOrderItems)) {
          const poRef = db.collection('Companies').doc(company_code).collection('PurchaseOrders').doc();
          const totalAmount = items.reduce((sum, item) => sum + item.total_price, 0);

          transaction.set(poRef, {
            vendor_id: vendorId,
            branch_id: orderData?.branch_id || '',
            expected_date: orderData?.delivery_date || '', // 수주 배송일에 맞춰 발주 납기일 지정
            total_amount: totalAmount,
            status: 'PENDING',
            sales_order_id: orderId, // 원본 수주서 트래킹
            created_at: FieldValue.serverTimestamp(),
            created_by: 'SYSTEM_PIPELINE'
          });

          items.forEach(item => {
            const poItemRef = poRef.collection('Items').doc();
            transaction.set(poItemRef, item);
          });
        }

        NotificationTriggerService.sendNotification(company_code, {
          title: '자동 발주서 생성 알림',
          message: `수주서(${orderId}) 재고 부족으로 인해 발주서가 자동 생성되었습니다.`,
          type: 'WARNING'
        }, transaction);

      } else {
        NotificationTriggerService.sendNotification(company_code, {
          title: '수주 승인 완료',
          message: `수주서(${orderId})가 승인되어 출하 대기 중입니다.`,
          type: 'SUCCESS'
        }, transaction);
      }

      transaction.set(idLogRef, {
        action: 'APPROVE_SALES',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      });

      return { success: true, status: newStatus };
    });
  }

  /**
   * 수주 반려 파이프라인
   */
  static async rejectSalesOrder(company_code: string, orderId: string, uid: string, reason?: string) {
    const db = getFirestore();
    const orderRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc(orderId);
    const idLogRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(`reject_${orderId}`);

    return await db.runTransaction(async (transaction) => {
      const idLogDoc = await transaction.get(idLogRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Already rejected');
      }

      const orderDoc = await transaction.get(orderRef);
      if (!orderDoc.exists) throw new Error('Order not found');

      transaction.update(orderRef, {
        status: 'CANCELLED',
        reject_reason: reason || '',
        updated_at: FieldValue.serverTimestamp(),
        updated_by: uid
      });

      NotificationTriggerService.sendNotification(company_code, {
        title: '수주 반려 처리 완료',
        message: `수주서(${orderId})가 반려(취소)되었습니다.${reason ? ` 사유: ${reason}` : ''}`,
        type: 'WARNING'
      }, transaction);

      transaction.set(idLogRef, {
        action: 'REJECT_SALES',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      });

      return { success: true, status: 'CANCELLED' };
    });
  }
}

