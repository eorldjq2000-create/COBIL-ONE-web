import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { SalesOrderPayload } from '@/validators/scm.schema';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { generateDocNumber } from '@/lib/counters/docCounters';

export class SalesService {
  /**
   * 영업 수주 생성 (단가 검증 및 PENDING_PRICE_APPROVAL 분기 포함)
   */
  static async createOrder(company_code: string, payload: SalesOrderPayload, uid: string, role: string) {
    const db = getFirestore();
    const idempotencyRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(payload.idempotency_key);
    const orderRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc();

    const companyItems = await listCompanyItems(db, company_code);
    const masterPrices = new Map<string, number>();
    for (const it of companyItems) {
      const p = Number(it.data.price) || 0;
      if (!masterPrices.has(it.id)) masterPrices.set(it.id, p);
      const sku = typeof it.data.sku_code === 'string' ? it.data.sku_code : '';
      if (sku && !masterPrices.has(sku)) masterPrices.set(sku, p);
    }

    return await db.runTransaction(async (transaction) => {
      // 1. 멱등성 키 존재 여부 확인
      const idLogDoc = await transaction.get(idempotencyRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Duplicate request detected');
      }

      // 2. 일련번호 채번
      const orderNumber = await generateDocNumber({
        company_code,
        prefix: 'SO',
        transaction,
      });

      // 3. 단가 검증 및 품목 계산
      let needsPriceApproval = false;
      let totalSupplyAmount = 0;
      let totalVat = 0;

      const itemsToSave = payload.items.map(clientItem => {
        let finalPrice = 0;

        if (clientItem.item_id === null || clientItem.item_id === undefined) {
          // 간이 품목(item_id null): 원장 단가 조회 없이 클라이언트 price 사용
          finalPrice = clientItem.price ?? 0;
          if (role !== 'master' && role !== 'admin' && role !== 'MANAGER') {
            needsPriceApproval = true;
          }
        } else {
          // 등록 품목: 기존 규칙(원장 단가/역할 승인)
          const masterPrice = masterPrices.get(clientItem.item_id) || 0;
          finalPrice = masterPrice;

          // 특별 할인/예외 단가가 입력된 경우
          if (clientItem.price !== undefined && clientItem.price !== masterPrice) {
            if (role === 'master' || role === 'admin' || role === 'MANAGER') {
              finalPrice = clientItem.price; // 매니저 이상은 예외 단가 즉시 허용
            } else {
              finalPrice = clientItem.price; // 임시로 예외 단가 반영하되
              needsPriceApproval = true;     // 승인 대기 상태로 강제 전환
            }
          }
        }

        const supplyAmount = Math.floor(finalPrice * clientItem.quantity);
        const vat = Math.floor(supplyAmount * 0.1);
        const totalPrice = supplyAmount + vat;

        totalSupplyAmount += supplyAmount;
        totalVat += vat;

        const canonical = normalizeItemIdentifier({
          item_id: clientItem.item_id,
          itemName: clientItem.item_name,
          spec: clientItem.spec,
        });

        return {
          ...clientItem,
          item_id: clientItem.item_id ?? null,
          spec: clientItem.spec || '',
          canonical_code: canonical.canonicalCode,
          mat_code: canonical.matCode,
          sku_code: canonical.skuCode,
          price: finalPrice,
          supply_amount: supplyAmount,
          vat: vat,
          total_price: totalPrice,
          shipped_qty: 0,
          remaining_qty: clientItem.quantity,
        };
      });

      const totalOrderAmount = totalSupplyAmount + totalVat;

      // 4. 수주서 본체 기록
      const orderData = {
        order_number: orderNumber,
        client_id: payload.client_id,
        client_name: payload.client_name,
        branch_id: payload.branch_id,
        delivery_date: payload.delivery_date,
        ...(payload.quotation_id ? { quotation_id: payload.quotation_id } : {}),
        ...(payload.memo ? { memo: payload.memo } : {}),
        ...(payload.supply_date ? { supply_date: payload.supply_date } : {}),
        items: itemsToSave,
        supply_amount: totalSupplyAmount,
        vat: totalVat,
        total_amount: totalOrderAmount,
        schema_version: 2,
        status: needsPriceApproval ? "PENDING_PRICE_APPROVAL" : "PENDING",
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      };

      transaction.set(orderRef, orderData);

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
