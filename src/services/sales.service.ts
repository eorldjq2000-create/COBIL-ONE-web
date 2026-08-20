import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { SalesOrderPayload } from '@/validators/scm.schema';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';

export class SalesService {
  /**
   * 영업 수주 생성 (단가 검증 및 PENDING_PRICE_APPROVAL 분기 포함)
   */
  static async createOrder(company_code: string, payload: SalesOrderPayload, uid: string, role: string) {
    const db = getFirestore();
    const idempotencyRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(payload.idempotency_key);
    const orderRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc();

    return await db.runTransaction(async (transaction) => {
      // 1. 멱등성 키 존재 여부 확인
      const idLogDoc = await transaction.get(idempotencyRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Duplicate request detected');
      }

      // 2. 단가 검증을 위한 품목 정보 일괄 로드
      const itemIds = payload.items.map(i => i.item_id);
      const itemsSnapshot = await transaction.get(
        db.collection('Companies').doc(company_code).collection('Master_Items').where('__name__', 'in', itemIds)
      );

      const masterPrices = new Map<string, number>();
      itemsSnapshot.forEach(doc => {
        masterPrices.set(doc.id, doc.data().price || 0);
      });

      let needsPriceApproval = false;
      let totalOrderAmount = 0;

      const itemsToSave = payload.items.map(clientItem => {
        const masterPrice = masterPrices.get(clientItem.item_id) || 0;
        let finalPrice = masterPrice;
        
        // 특별 할인/예외 단가가 입력된 경우
        if (clientItem.price !== undefined && clientItem.price !== masterPrice) {
          if (role === 'master' || role === 'admin' || role === 'MANAGER') {
            finalPrice = clientItem.price; // 매니저 이상은 예외 단가 즉시 허용
          } else {
            finalPrice = clientItem.price; // 임시로 예외 단가 반영하되
            needsPriceApproval = true;     // 승인 대기 상태로 강제 전환
          }
        }
        
        const finalAmount = Math.floor(finalPrice * clientItem.quantity);
        totalOrderAmount += finalAmount;
        
        const canonical = normalizeItemIdentifier({
          item_id: clientItem.item_id,
          itemName: clientItem.item_name,
        });

        return {
          ...clientItem,
          canonical_code: canonical.canonicalCode,
          mat_code: canonical.matCode,
          sku_code: canonical.skuCode,
          price: finalPrice,
          total_price: finalAmount
        };
      });

      // 3. 수주서 본체 기록
      const orderData = {
        client_id: payload.client_id,
        client_name: payload.client_name,
        branch_id: payload.branch_id,
        delivery_date: payload.delivery_date,
        total_amount: totalOrderAmount,
        status: needsPriceApproval ? "PENDING_PRICE_APPROVAL" : "PENDING",
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      };

      transaction.set(orderRef, orderData);

      // 4. 수주서 품목 기록 (원자성 확보)
      itemsToSave.forEach(item => {
        const itemRef = orderRef.collection('Items').doc();
        transaction.set(itemRef, item);
      });

      // 5. 멱등성 로그 기록
      transaction.set(idempotencyRef, {
        action: 'CREATE_SALES_ORDER',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      });

      return orderRef.id;
    });
  }
}
