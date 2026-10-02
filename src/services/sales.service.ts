import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { SalesOrderPayload } from '@/validators/scm.schema';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { computeClientExposure, type ClientExposureLedgerEntry } from '@/lib/sales/clientExposure';
import { RankWeight, type RankType } from '@/constants/rankWeight';

export interface UserRankContext {
  role?: string | null; rank?: string | null; company_code?: string; [key: string]: unknown;
}

export interface CreditOverridePayload { reason: string; }

export interface CreditLimitDetail {
  creditLimit: number; currentArBalance: number; totalOrderAmount: number; exceededAmount: number;
}

export class CreditLimitExceededError extends Error {
  readonly code = 'CREDIT_LIMIT_EXCEEDED';
  readonly status = 409;
  readonly detail: CreditLimitDetail;
  constructor(detail: CreditLimitDetail) {
    const l = detail.creditLimit.toLocaleString();
    const a = detail.currentArBalance.toLocaleString();
    const o = detail.totalOrderAmount.toLocaleString();
    const e = detail.exceededAmount.toLocaleString();
    super(`신용 한도 초과: 한도 ${l}원, 현재 미수 ${a}원, 이번 수주 ${o}원, 초과액 ${e}원`);
    this.name = 'CreditLimitExceededError';
    this.detail = detail;
  }
}

export class CreditOverrideForbiddenError extends Error {
  readonly code = 'CREDIT_OVERRIDE_FORBIDDEN';
  readonly status = 403;
  constructor(message = '신용 한도 초과 승인 권한이 없습니다.') {
    super(message);
    this.name = 'CreditOverrideForbiddenError';
  }
}

export function canOverrideCreditLimit(user?: UserRankContext | null): boolean {
  if (!user) return false;
  if (user.role === 'master' || user.role === 'admin') return true;
  if (user.rank && user.rank in RankWeight) {
    return (RankWeight[user.rank as RankType] ?? 0) >= 80;
  }
  return false;
}

export class SalesService {
  /**
   * 영업 수주 생성 (신용한도 강제 검증 및 단가 승인 분기 포함)
   */
  static async createOrder(
    company_code: string, payload: SalesOrderPayload & { credit_override?: CreditOverridePayload },
    uid: string, roleOrUser: string | UserRankContext,
    options?: { credit_override?: CreditOverridePayload; userData?: UserRankContext }
  ) {
    const userAuth: UserRankContext =
      typeof roleOrUser === 'string' ? (options?.userData ?? { role: roleOrUser }) : roleOrUser;
    const role = userAuth.role || '';
    const creditOverride = options?.credit_override ?? payload.credit_override;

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
      // 1. 멱등성 및 거래처 신용한도 사전 조회 (Read Phase)
      const idLogDoc = await transaction.get(idempotencyRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Duplicate request detected');
      }

      const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(payload.client_id);
      const clientDoc = await transaction.get(clientRef);
      let currentArBalance = 0;
      let clientLimit = 0;
      if (clientDoc.exists) {
        const clientData = clientDoc.data() as { credit_limit?: number } | undefined;
        clientLimit = Number(clientData?.credit_limit ?? 0);
        if (clientLimit > 0) {
          const recCol = db.collection('Companies').doc(company_code).collection('clientReceivables');
          const receivablesQuery = recCol.where('client_id', '==', payload.client_id);
          const receivablesSnap = await transaction.get(receivablesQuery);
          const entries = receivablesSnap.docs.map((d: { data: () => unknown }) => d.data() as ClientExposureLedgerEntry);
          currentArBalance = computeClientExposure(entries);
        }
      }

      // 2. 단가 검증 및 품목 계산
      let needsPriceApproval = false;
      let totalSupplyAmount = 0;
      let totalVat = 0;

      const itemsToSave = payload.items.map((clientItem) => {
        let finalPrice = 0;
        if (clientItem.item_id === null || clientItem.item_id === undefined) {
          finalPrice = clientItem.price ?? 0;
          if (role !== 'master' && role !== 'admin' && role !== 'MANAGER') needsPriceApproval = true;
        } else {
          const masterPrice = masterPrices.get(clientItem.item_id) || 0;
          finalPrice = masterPrice;
          if (clientItem.price !== undefined && clientItem.price !== masterPrice) {
            if (role === 'master' || role === 'admin' || role === 'MANAGER') {
              finalPrice = clientItem.price;
            } else {
              finalPrice = clientItem.price;
              needsPriceApproval = true;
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
      // 3. 신용 한도 강제 검증 (채번 및 쓰기 전)
      let creditOverrideRecord: { by: string; reason: string; at: string; exceeded_amount: number } | null = null;
      if (clientDoc.exists && clientLimit > 0) {
        const totalExposure = currentArBalance + totalOrderAmount;
        if (totalExposure > clientLimit) {
          const exceededAmount = totalExposure - clientLimit;
          if (creditOverride !== undefined) {
            if (!canOverrideCreditLimit(userAuth)) throw new CreditOverrideForbiddenError();
            const reason = typeof creditOverride.reason === 'string' ? creditOverride.reason.trim() : '';
            if (reason.length < 1 || reason.length > 200) {
              throw new CreditOverrideForbiddenError('유효한 한도 초과 승인 사유(1~200자)가 필요합니다.');
            }
            creditOverrideRecord = { by: uid, reason, at: new Date().toISOString(), exceeded_amount: exceededAmount };
          } else {
            throw new CreditLimitExceededError({ creditLimit: clientLimit, currentArBalance, totalOrderAmount, exceededAmount });
          }
        }
      }

      // 4. 일련번호 채번 (모든 검증 통과 후)
      const orderNumber = await generateDocNumber({ company_code, prefix: 'SO', transaction });

      // 5. 수주서 본체 기록
      const orderData = {
        order_number: orderNumber, client_id: payload.client_id, client_name: payload.client_name,
        branch_id: payload.branch_id, delivery_date: payload.delivery_date,
        ...(payload.quotation_id ? { quotation_id: payload.quotation_id } : {}),
        ...(payload.memo ? { memo: payload.memo } : {}),
        ...(payload.supply_date ? { supply_date: payload.supply_date } : {}),
        ...(creditOverrideRecord ? { credit_override: creditOverrideRecord } : {}),
        items: itemsToSave, supply_amount: totalSupplyAmount, vat: totalVat,
        total_amount: totalOrderAmount, schema_version: 2,
        status: needsPriceApproval ? 'PENDING_PRICE_APPROVAL' : 'PENDING',
        created_at: FieldValue.serverTimestamp(), created_by: uid,
      };
      transaction.set(orderRef, orderData);
      // 6. 멱등성 로그 기록
      transaction.set(idempotencyRef, {
        action: 'CREATE_SALES_ORDER',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
      });
      return orderRef.id;
    });
  }
}
