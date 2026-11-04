import { FieldValue } from 'firebase-admin/firestore';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { toKstDateString } from '@/lib/kst';
import { claimInTx, recordInTx, hashRequestBody } from '@/lib/idempotency/claimKey';
import { calculateSettlementAmount } from '@/lib/production/subcontract/subcontractInvariants';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';
import type { SubcontractOrder } from '@/lib/production/subcontract/types';

export interface SettleSubcontractOrderInput {
  order_id: string;
  idempotency_key?: string | null;
}

export interface SettleSubcontractOrderResult {
  success: boolean;
  order_id: string;
  settled_amount: number;
  payable_id: string;
  journal_id: string;
  status: 'SETTLED';
  replayed?: boolean;
}

export async function settleSubcontractOrder(
  db: any,
  company_code: string,
  input: SettleSubcontractOrderInput,
  actor: { uid: string; role?: string; userData?: any }
): Promise<SettleSubcontractOrderResult> {
  const companyRef = db.collection('Companies').doc(company_code);
  const orderRef = companyRef.collection('SubcontractOrders').doc(input.order_id);

  // 계정과목표에 '외주가공비' 존재 여부 점검 (없으면 fallback: '831' 수수료비용 사용 및 REPORT open 기록)
  const chartSubExpense = ACCOUNT_CHART.find((a) => a.name === '외주가공비');
  const expenseCode = chartSubExpense?.code || '831';
  const expenseName = chartSubExpense?.name || '외주가공비';

  const isFinanceSubscribed = await checkModuleEntitlement(company_code, 'finance', actor.role || 'staff')
    .then((r) => r.allowed)
    .catch(() => false);

  const bodyHash = hashRequestBody({ order_id: input.order_id });
  let result!: SettleSubcontractOrderResult;

  await db.runTransaction(async (transaction: any) => {
    let claimRef: any = null;
    if (input.idempotency_key) {
      const claimResult = await claimInTx(transaction, db, {
        cc: company_code,
        uid: actor.uid,
        scope: 'SUBCONTRACT_SETTLE',
        key: input.idempotency_key,
        bodyHash,
      });
      if ('replay' in claimResult) {
        result = { ...(claimResult.replay as SettleSubcontractOrderResult), replayed: true };
        return;
      }
      claimRef = claimResult.claim;
    }

    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists) {
      throw Object.assign(new Error('외주 발주서를 찾을 수 없습니다.'), { status: 404 });
    }
    const orderData = orderSnap.data() as SubcontractOrder;

    if (orderData.status === 'SETTLED') {
      throw Object.assign(new Error('이미 정산 완료된 외주 발주서입니다.'), { status: 409 });
    }
    if (!orderData.received_qty || orderData.received_qty <= 0) {
      throw Object.assign(new Error('정산할 가공품 입고 내역이 없습니다.'), { status: 400 });
    }

    const settlementAmount = calculateSettlementAmount(orderData.received_qty, orderData.unit_price);
    if (settlementAmount <= 0) {
      throw Object.assign(new Error('정산 금액이 0원 이하입니다.'), { status: 400 });
    }

    // 회계 모듈 구독 중이면 월 마감 잠금 검사
    if (isFinanceSubscribed) {
      await assertMonthOpen(db, company_code, toKstDateString(), transaction);
    }

    // 1. 매입채무(supplierPayables) 등록
    const payableId = `PAY_SC_${orderData.id}`;
    const payableRef = companyRef.collection('supplierPayables').doc(payableId);
    const payableData = {
      type: 'PURCHASE',
      amount: settlementAmount,
      account_code: '251',
      ref_type: 'INBOUND',
      ref_id: `SC_${orderData.id}`,
      po_id: orderData.id,
      supplier_id: orderData.subcontractor_id,
      supplier_name: orderData.subcontractor_name,
      branch_id: orderData.branch_uid || '',
      occurred_at: toKstDateString(),
      allocated_amount: 0,
      created_by: actor.uid,
      created_at: new Date().toISOString(),
    };
    transaction.set(payableRef, payableData);

    // 2. 분개 전표(JournalEntries) 자동 생성
    const journalRef = companyRef.collection('JournalEntries').doc();
    const journalData = {
      type: 'MANUAL' as const,
      date: toKstDateString(),
      total_amount: settlementAmount,
      description: `[외주정산] 발주 ${orderData.no} 외주가공비 정산`,
      source: 'SUBCONTRACT',
      source_doc_id: orderData.id,
      status: 'POSTED' as const,
      lines: [
        {
          account_code: expenseCode,
          account_name: expenseName,
          debit: settlementAmount,
          credit: 0,
          memo: `[외주가공비] 발주 ${orderData.no} (${orderData.item_name})`,
        },
        {
          account_code: '251',
          account_name: '외상매입금',
          debit: 0,
          credit: settlementAmount,
          memo: `[외상매입금] 발주 ${orderData.no} (${orderData.subcontractor_name})`,
        },
      ],
      created_at: new Date().toISOString(),
      created_by: actor.uid,
      ...(orderData.branch_uid ? { branch_uid: orderData.branch_uid } : {}),
    };
    JournalEntrySchema.parse(journalData);
    assertBalanced(journalData);
    transaction.set(journalRef, journalData);

    // 3. 외주 발주서 정산 상태 갱신
    transaction.update(orderRef, {
      status: 'SETTLED',
      settled_amount: settlementAmount,
      settled_at: FieldValue.serverTimestamp(),
      settled_by: actor.uid,
      payable_id: payableId,
      journal_id: journalRef.id,
      updated_at: FieldValue.serverTimestamp(),
    });

    result = {
      success: true,
      order_id: orderData.id,
      settled_amount: settlementAmount,
      payable_id: payableId,
      journal_id: journalRef.id,
      status: 'SETTLED',
    };

    if (claimRef) {
      recordInTx(transaction, claimRef, { bodyHash, response: result });
    }
  });

  return result;
}
