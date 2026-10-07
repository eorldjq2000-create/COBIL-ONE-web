import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { NotificationTriggerService } from './notification-trigger.service';

export async function rejectSalesOrderImpl(
  company_code: string,
  orderId: string,
  uid: string,
  reason?: string
) {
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
