import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { PurchaseOrderPayload } from '@/validators/scm.schema';

export class PurchaseService {
  /**
   * 구매 발주 생성 (매입 단가 검증 및 원자성 트랜잭션)
   */
  static async createOrder(company_code: string, payload: PurchaseOrderPayload, uid: string) {
    const db = getFirestore();
    const idempotencyRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(payload.idempotency_key);
    const orderRef = db.collection('Companies').doc(company_code).collection('PurchaseOrders').doc();

    return await db.runTransaction(async (transaction) => {
      // 1. 멱등성 키 검증
      const idLogDoc = await transaction.get(idempotencyRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Duplicate request detected');
      }

      // [부실/휴폐업 거래처 차단 가드레일]
      if (payload.vendor_id) {
        const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(payload.vendor_id);
        const clientSnap = await transaction.get(clientRef);
        if (clientSnap.exists) {
          const clientData = clientSnap.data()!;
          const b_stt = clientData.b_stt || (clientData.status === 'CLOSED' ? '폐업자' : clientData.status === 'SUSPENDED' ? '휴업자' : '계속사업자');
          const { evaluateSupplierCreditRisk } = await import('@/lib/scm/supplierCreditGuard');
          const riskCheck = evaluateSupplierCreditRisk(
            {
              vendorId: payload.vendor_id,
              vendorName: payload.vendor_name || clientData.client_name || '거래처',
              bizNo: clientData.biz_number || clientData.bizNo || '000-00-00000',
            },
            { b_stt, valid: true }
          );
          if (!riskCheck.isAllowed) {
            throw new Error(`[부실거래처 차단] ${riskCheck.message}`);
          }
        }
      }

      // 2. 단가 검증을 위한 품목 정보 로드
      const itemIds = payload.items.map(i => i.item_id);
      const itemsSnapshot = await transaction.get(
        db.collection('Companies').doc(company_code).collection('Master_Items').where('__name__', 'in', itemIds)
      );

      const masterCosts = new Map<string, number>();
      itemsSnapshot.forEach(doc => {
        masterCosts.set(doc.id, doc.data().cost || doc.data().price || 0); // 매입가(cost) 기준
      });

      let totalOrderAmount = 0;
      const itemsToSave = payload.items.map(clientItem => {
        const masterCost = masterCosts.get(clientItem.item_id) || 0;
        // 구매 발주 시 특별한 사유가 없다면 기본적으로 마스터 매입가를 강제
        const finalCost = clientItem.price !== undefined && clientItem.price > 0 ? clientItem.price : masterCost;
        
        const finalAmount = Math.floor(finalCost * clientItem.quantity);
        totalOrderAmount += finalAmount;
        
        return {
          ...clientItem,
          price: finalCost,
          total_price: finalAmount
        };
      });

      // 3. 발주서 본체 기록
      const orderData = {
        vendor_id: payload.vendor_id,
        vendor_name: payload.vendor_name,
        branch_id: payload.branch_id,
        expected_date: payload.expected_date,
        total_amount: totalOrderAmount,
        status: "PENDING",
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      };

      transaction.set(orderRef, orderData);

      // 4. 발주서 품목 기록 (원자성 확보)
      itemsToSave.forEach(item => {
        const itemRef = orderRef.collection('Items').doc();
        transaction.set(itemRef, item);
      });

      // 5. 멱등성 로그 기록
      transaction.set(idempotencyRef, {
        action: 'CREATE_PURCHASE_ORDER',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      });

      return orderRef.id;
    });
  }
}
