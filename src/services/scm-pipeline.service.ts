import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { NotificationTriggerService } from './notification-trigger.service';
import { listCompanyItems } from '@/lib/inventory/companyItems';

export interface ApproveSalesOrderOptions {
  role?: string;
  canApprovePrice?: boolean;
}

export class ScmPipelineService {
  /** 수주 승인 파이프라인 (재고 검증 및 자동 발주 연계) */
  static async approveSalesOrder(
    company_code: string,
    orderId: string,
    uid: string,
    options?: ApproveSalesOrderOptions
  ) {
    const db = getFirestore();
    const orderRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc(orderId);
    const idLogRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(`approve_${orderId}`);

    // ponytail: 승인 시 재고는 확인만 한다(예약 없음) — 실차감은 출고(/api/logistics/shipments). 동시 수주 과다 승인을 막으려면 예약 원장
    const companyItems = await listCompanyItems(db, company_code);
    const itemMap = new Map<string, { quantity: number; price: number; preferred_vendor_id?: string; vendor_id?: string; name?: string }>();
    for (const it of companyItems) {
      const d = it.data, q = Number(d.quantity) || 0, p = Number(d.price) || 0;
      const v = (d.preferred_vendor_id as string) || (d.vendor_id as string) || undefined;
      const name = (d.item_name as string) || (d.name as string) || undefined;
      const keys = [it.id];
      if (typeof d.sku_code === 'string' && d.sku_code && d.sku_code !== it.id) keys.push(d.sku_code);
      for (const k of keys) {
        const cur = itemMap.get(k);
        if (cur) cur.quantity += q;
        else itemMap.set(k, { quantity: q, price: p, preferred_vendor_id: v, vendor_id: v, name });
      }
    }

    return await db.runTransaction(async (transaction) => {
      const idLogDoc = await transaction.get(idLogRef);
      if (idLogDoc.exists) throw new Error('Idempotency collision: Already approved');

      const orderDoc = await transaction.get(orderRef);
      if (!orderDoc.exists) {
        const err = new Error('Order not found');
        (err as any).status = 404;
        throw err;
      }
      const orderData = orderDoc.data() || {};
      const currentStatus = orderData.status;

      // 트랜잭션 안에서 현재 상태 확인
      if (['CANCELLED', 'REJECTED', 'APPROVED', 'WAITING_SHIPMENT', 'WAITING_PURCHASE'].includes(currentStatus)) {
        const err = new Error(`이미 승인되었거나 취소/반려된 수주입니다. (현재 상태: ${currentStatus})`);
        (err as any).status = 409;
        throw err;
      }
      if (currentStatus !== 'PENDING' && currentStatus !== 'PENDING_PRICE_APPROVAL') {
        const err = new Error(`승인할 수 없는 상태입니다: ${currentStatus}`);
        (err as any).status = 409;
        throw err;
      }
      if (currentStatus === 'PENDING_PRICE_APPROVAL') {
        const role = options?.role;
        const canApprove = options?.canApprovePrice ?? (role === 'master' || role === 'admin' || role === 'MANAGER');
        if (!canApprove) {
          const err = new Error('가격 승인 권한이 필요합니다.');
          (err as any).status = 403;
          throw err;
        }
      }

      // Items 하위컬렉션 우선, 비어 있으면 문서 items 배열 사용 (둘 다 비면 400)
      const itemsSnapshot = await transaction.get(orderRef.collection('Items'));
      let orderItems = itemsSnapshot.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      if (orderItems.length === 0 && Array.isArray(orderData.items) && orderData.items.length > 0) {
        orderItems = orderData.items.map((item: any, idx: number) => ({
          id: item.item_id || `item_${idx}`,
          item_id: item.item_id || item.sku_code || item.item_code || `item_${idx}`,
          item_name: item.item_name || item.name || '',
          quantity: Number(item.quantity ?? item.qty) || 0,
          price: Number(item.price ?? item.unit_price) || 0,
          total_price: Number(item.total_price ?? item.total_amount) || 0,
          ...item
        }));
      }
      if (orderItems.length === 0) {
        const err = new Error('수주 품목이 없습니다.');
        (err as any).status = 400;
        throw err;
      }
      const nonFItems = orderItems.filter(i => !(Boolean(i.price_key?.startsWith('F:') || i.item_key?.startsWith('F:')) && !i.item_id));
      if (nonFItems.length > 0 && nonFItems.map(i => i.item_id).filter(Boolean).length === 0) {
        const err = new Error('유효한 품목 식별자가 없습니다.');
        (err as any).status = 400;
        throw err;
      }
      let isStockShortage = false;
      const purchaseOrderItems: Record<string, any[]> = {};
      const unmatchedItemIds: string[] = [];

      for (const orderItem of orderItems) {
        const isF = Boolean((orderItem.price_key?.startsWith('F:') || orderItem.item_key?.startsWith('F:')) && !orderItem.item_id);
        if (isF) continue;
        const masterItem = itemMap.get(orderItem.item_id) || (orderItem.sku_code ? itemMap.get(orderItem.sku_code) : undefined);
        if (!masterItem) {
          unmatchedItemIds.push(orderItem.item_id);
          continue;
        }

        const availableStock = masterItem.quantity || 0, requiredQty = orderItem.quantity || 0;
        if (availableStock < requiredQty) {
          isStockShortage = true;
          const shortageQty = requiredQty - availableStock;
          const vendorId = masterItem.preferred_vendor_id ?? masterItem.vendor_id ?? 'UNKNOWN_VENDOR';
          const price = masterItem.price || 0;
          if (!purchaseOrderItems[vendorId]) purchaseOrderItems[vendorId] = [];
          purchaseOrderItems[vendorId].push({
            item_id: orderItem.item_id, item_name: orderItem.item_name || masterItem.name || '',
            quantity: shortageQty, price, total_price: price * shortageQty
          });
        }
      }

      const newStatus = isStockShortage ? 'WAITING_PURCHASE' : 'WAITING_SHIPMENT';
      const orderUpdate: Record<string, any> = {
        status: newStatus, updated_at: FieldValue.serverTimestamp(), updated_by: uid,
        ...(unmatchedItemIds.length > 0 ? { unmatched_item_ids: unmatchedItemIds } : {})
      };
      transaction.update(orderRef, orderUpdate);

      if (isStockShortage) {
        for (const [vendorId, items] of Object.entries(purchaseOrderItems)) {
          const poRef = db.collection('Companies').doc(company_code).collection('PurchaseOrders').doc();
          transaction.set(poRef, {
            vendor_id: vendorId, branch_id: orderData?.branch_id || '',
            expected_date: orderData?.delivery_date || '',
            total_amount: items.reduce((sum, item) => sum + item.total_price, 0),
            status: 'PENDING', sales_order_id: orderId,
            created_at: FieldValue.serverTimestamp(), created_by: 'SYSTEM_PIPELINE'
          });
          items.forEach(item => transaction.set(poRef.collection('Items').doc(), item));
        }
      }
      try {
        const notif = isStockShortage
          ? { title: '자동 발주서 생성 알림', message: `수주서(${orderId}) 재고 부족으로 인해 발주서가 자동 생성되었습니다.`, type: 'WARNING' as const }
          : { title: '수주 승인 완료', message: `수주서(${orderId})가 승인되어 출하 대기 중입니다.`, type: 'SUCCESS' as const };
        await NotificationTriggerService.sendNotification(company_code, notif, transaction);
      } catch (e) {
        console.warn('[scm-pipeline] notify failed (ignored):', e);
      }

      transaction.set(idLogRef, { action: 'APPROVE_SALES', created_at: FieldValue.serverTimestamp(), created_by: uid });
      return { success: true, status: newStatus };
    });
  }

  /** 수주 반려 파이프라인 */
  static async rejectSalesOrder(company_code: string, orderId: string, uid: string, reason?: string) {
    const db = getFirestore();
    const orderRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc(orderId);
    const idLogRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(`reject_${orderId}`);

    return await db.runTransaction(async (transaction) => {
      const idLogDoc = await transaction.get(idLogRef);
      if (idLogDoc.exists) throw new Error('Idempotency collision: Already rejected');

      const orderDoc = await transaction.get(orderRef);
      if (!orderDoc.exists) {
        const err = new Error('Order not found');
        (err as any).status = 404;
        throw err;
      }

      const currentStatus = orderDoc.data()?.status;
      if (['CANCELLED', 'REJECTED', 'APPROVED', 'WAITING_SHIPMENT', 'WAITING_PURCHASE'].includes(currentStatus)) {
        const err = new Error(`승인 전 상태의 주문만 반려할 수 있습니다. (현재 상태: ${currentStatus})`);
        (err as any).status = 409;
        throw err;
      }

      transaction.update(orderRef, {
        status: 'REJECTED', reject_reason: reason || '', updated_at: FieldValue.serverTimestamp(), updated_by: uid
      });

      try {
        await NotificationTriggerService.sendNotification(company_code, {
          title: '수주 반려 처리 완료', message: `수주서(${orderId})가 반려되었습니다.${reason ? ` 사유: ${reason}` : ''}`, type: 'WARNING'
        }, transaction);
      } catch (e) {
        console.warn('[scm-pipeline] notify failed (ignored):', e);
      }

      transaction.set(idLogRef, { action: 'REJECT_SALES', created_at: FieldValue.serverTimestamp(), created_by: uid });
      return { success: true, status: 'REJECTED' };
    });
  }
}
