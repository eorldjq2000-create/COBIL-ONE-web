import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { PurchaseOrderPayload } from '@/validators/scm.schema';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { docBranchUid, actorBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';
import { findContractPrice } from '@/lib/scm/priceMasterEngine';
import { VendorItemPriceContract } from '@/types/priceMaster';
import { toKstDateString } from '@/lib/kst';

export class PurchaseService {
  /**
   * 구매 발주 생성 (매입 단가 검증 및 원자성 트랜잭션)
   */
  static async createOrder(
    company_code: string,
    payload: PurchaseOrderPayload,
    uid: string,
    options?: { branchSource?: { branch_uid?: unknown } | null; userData?: unknown }
  ) {
    const db = getFirestore();
    const actorBranch = options?.userData
      ? actorBranchUid(options.userData)
      : await resolveActorBranchUid(db, company_code, uid);
    const branchUid = options?.branchSource
      ? docBranchUid({ actor: actorBranch, source: options.branchSource })
      : actorBranch;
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

      // [품목 ID 가드레일]: 실제 품목 ID 필수(공백 아닌 문자열 1~100자) 및 중복 검증
      if (!payload.items || !Array.isArray(payload.items) || payload.items.length === 0) {
        const err: any = new Error('Items list cannot be empty');
        err.status = 400;
        err.statusCode = 400;
        throw err;
      }

      for (const clientItem of payload.items) {
        if (
          !clientItem.item_id ||
          typeof clientItem.item_id !== 'string' ||
          clientItem.item_id.trim().length < 1 ||
          clientItem.item_id.trim().length > 100
        ) {
          const err: any = new Error('Invalid item_id: item ID must be a non-empty string between 1 and 100 characters');
          err.status = 400;
          err.statusCode = 400;
          throw err;
        }
      }

      // 같은 item_id 두 줄이면 400
      const itemIds = payload.items.map(i => i.item_id.trim());
      if (new Set(itemIds).size !== itemIds.length) {
        const err: any = new Error('Duplicate item_id in items');
        err.status = 400;
        err.statusCode = 400;
        throw err;
      }

      let contracts: VendorItemPriceContract[] = [];
      if (payload.vendor_id) {
        const contractsRef = db.collection('Companies').doc(company_code).collection('PriceContracts');
        const snap = await transaction.get(contractsRef.where('vendor_id', '==', payload.vendor_id).limit(500));
        contracts = snap.docs ? snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() })) : [];
      }

      const orderDateStr = typeof payload.expected_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(payload.expected_date)
        ? payload.expected_date.substring(0, 10)
        : toKstDateString();

      let totalOrderAmount = 0;
      const itemsToSave = payload.items.map(clientItem => {
        const cleanItemId = clientItem.item_id.trim();
        const matched = payload.vendor_id ? findContractPrice(contracts, payload.vendor_id, cleanItemId, orderDateStr) : null;
        const clientPrice = typeof clientItem.price === 'number' && clientItem.price >= 0 ? clientItem.price : 0;

        let finalPrice = clientPrice;
        let priceSource: 'CONTRACT' | 'MANUAL' = 'MANUAL';
        let contractPrice: number | undefined;
        let priceDeviation: boolean | undefined;

        if (matched) {
          if (clientPrice === 0) {
            finalPrice = matched.contract_unit_price;
            priceSource = 'CONTRACT';
          } else if (clientPrice !== matched.contract_unit_price) {
            finalPrice = clientPrice;
            priceSource = 'MANUAL';
            contractPrice = matched.contract_unit_price;
            priceDeviation = true;
          } else {
            finalPrice = clientPrice;
            priceSource = 'CONTRACT';
          }
        }

        const finalAmount = Math.floor(finalPrice * clientItem.quantity);
        totalOrderAmount += finalAmount;

        return {
          ...clientItem,
          item_id: cleanItemId,
          price: finalPrice,
          total_price: finalAmount,
          price_source: priceSource,
          ...(contractPrice !== undefined ? { contract_price: contractPrice } : {}),
          ...(priceDeviation !== undefined ? { price_deviation: priceDeviation } : {}),
        };
      });

      // 3. 발주번호 원자적 채번
      const poNumber = await generateDocNumber({
        company_code,
        prefix: 'PO',
        transaction
      });

      // 4. 발주서 본체 기록
      const orderData = {
        po_number: poNumber,
        supplier_id: payload.vendor_id,
        supplier_name: payload.vendor_name,
        vendor_id: payload.vendor_id,
        vendor_name: payload.vendor_name,
        branch_id: payload.branch_id,
        branch: payload.branch_id,
        request_date: payload.expected_date,
        expected_date: payload.expected_date,
        total_amount: totalOrderAmount,
        status: "PENDING_APPROVAL",
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        pending_since: FieldValue.serverTimestamp(),
        branch_uid: branchUid,
      };

      transaction.set(orderRef, orderData);

      // 5. 발주서 품목 기록 (실제 품목 ID 문서명 사용 및 원자성 확보)
      itemsToSave.forEach(item => {
        const itemRef = orderRef.collection('Items').doc(item.item_id);
        transaction.set(itemRef, item);
      });

      // 6. 멱등성 로그 기록
      transaction.set(idempotencyRef, {
        action: 'CREATE_PURCHASE_ORDER',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      });

      return orderRef.id;
    });
  }
}
