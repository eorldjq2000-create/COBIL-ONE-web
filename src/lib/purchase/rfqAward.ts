import type { Firestore } from 'firebase-admin/firestore';
import crypto from 'crypto';
import { toKstDateTimeString } from '@/lib/kst';
import { isValidStrictDateString } from '@/lib/purchase/purchaseRequest.schema';
import { compareQuotes, requiresReason, validateAwardReason } from '@/lib/purchase/rfqCompare';
import { PurchaseService } from '@/services/purchase.service';
import type { RfqDoc, QuoteDoc } from '@/services/purchase/rfqTypes';

export interface AwardRfqParams {
  db: Firestore;
  cc: string;
  rfqId: string;
  vendorId: string;
  expectedDate: string;
  reason?: string | null;
  uid: string;
  userData?: any;
}

export type AwardRfqResult =
  | { success: true; status: 200; body: { success: true; poId: string; idempotent?: boolean } }
  | { success: false; status: number; body: { error: string; message?: string } };

type PreemptOutcome =
  | { type: 'ALREADY_AWARDED'; poId: string }
  | { type: 'ERROR'; status: number; error: string }
  | { type: 'PREEMPTED'; awardKey: string; rfqData: RfqDoc; vendorName: string; targetQuote: QuoteDoc };

const toMillis = (v: any): number =>
  v?.toDate?.()?.getTime?.() ?? (v instanceof Date ? v.getTime() : typeof v === 'string' || typeof v === 'number' ? new Date(v).getTime() : 0);

export async function awardRfq(params: AwardRfqParams): Promise<AwardRfqResult> {
  const { db, cc, rfqId, vendorId, expectedDate, reason, uid, userData } = params;
  if (!vendorId || typeof vendorId !== 'string' || !vendorId.trim()) {
    return { success: false, status: 400, body: { error: 'vendor_id가 필요합니다.' } };
  }
  if (!expectedDate || !isValidStrictDateString(expectedDate)) {
    return { success: false, status: 400, body: { error: '올바른 YYYY-MM-DD 날짜 형식이어야 합니다.' } };
  }

  const trimmedVendorId = vendorId.trim();
  const rfqRef = db.collection('Companies').doc(cc).collection('RFQs').doc(rfqId);

  // ① 선점 트랜잭션
  const preempt = await db.runTransaction(async (tx): Promise<PreemptOutcome> => {
    const rfqSnap = await tx.get(rfqRef);
    if (!rfqSnap.exists) return { type: 'ERROR', status: 404, error: 'RFQ를 찾을 수 없습니다.' };
    const rfqData = rfqSnap.data() as RfqDoc;
    if (rfqData.status === 'AWARDED') return { type: 'ALREADY_AWARDED', poId: rfqData.po_id || '' };
    if (rfqData.status === 'CANCELED') return { type: 'ERROR', status: 409, error: '취소된 RFQ는 낙찰할 수 없습니다.' };

    const isVendorInRfq = (rfqData.vendors || []).some((v) => v.vendor_id === trimmedVendorId);
    if (!isVendorInRfq) return { type: 'ERROR', status: 400, error: 'RFQ에 지정되지 않은 거래처입니다.' };

    const clientRef = db.collection('Companies').doc(cc).collection('Clients').doc(trimmedVendorId);
    const clientSnap = await tx.get(clientRef);
    if (!clientSnap.exists || clientSnap.data()?.is_deleted === true) {
      return { type: 'ERROR', status: 400, error: '거래처를 찾을 수 없습니다.' };
    }
    const vendorName = clientSnap.data()?.client_name || clientSnap.data()?.name || '거래처';

    const quotes: QuoteDoc[] = [];
    for (const v of rfqData.vendors || []) {
      const qSnap = await tx.get(rfqRef.collection('Quotes').doc(v.vendor_id));
      if (qSnap.exists) quotes.push({ ...(qSnap.data() as QuoteDoc), vendor_id: v.vendor_id });
    }

    const targetQuote = quotes.find((q) => q.vendor_id === trimmedVendorId);
    if (!targetQuote) return { type: 'ERROR', status: 400, error: '해당 거래처의 견적이 존재하지 않습니다.' };

    const compResult = compareQuotes(rfqData.items || [], quotes);
    const targetVendorEval = compResult.vendors.find((v) => v.vendor_id === trimmedVendorId);
    if (!targetVendorEval?.complete) return { type: 'ERROR', status: 400, error: '견적이 완료되지 않은 거래처입니다.' };

    if (requiresReason(trimmedVendorId, compResult) && !validateAwardReason(reason)) {
      return { type: 'ERROR', status: 400, error: '최저가가 아닌 경우 5자 이상의 사유를 입력해야 합니다.' };
    }

    let awardKey: string;
    if (rfqData.status === 'OPEN') {
      awardKey = crypto.randomUUID();
    } else if (rfqData.status === 'AWARDING') {
      if (Date.now() - toMillis(rfqData.converting_at) < 10 * 60 * 1000) {
        return { type: 'ERROR', status: 409, error: 'AWARD_IN_PROGRESS' };
      }
      awardKey = rfqData.award_key || crypto.randomUUID();
    } else {
      return { type: 'ERROR', status: 409, error: 'OPEN 상태의 RFQ만 낙찰할 수 있습니다.' };
    }

    tx.update(rfqRef, {
      status: 'AWARDING',
      award_key: awardKey,
      converting_by: uid,
      converting_at: new Date(),
      updated_at: toKstDateTimeString(),
    });

    return { type: 'PREEMPTED', awardKey, rfqData, vendorName, targetQuote };
  });

  if (preempt.type === 'ALREADY_AWARDED') {
    return { success: true, status: 200, body: { success: true, idempotent: true, poId: preempt.poId } };
  }
  if (preempt.type === 'ERROR') {
    return { success: false, status: preempt.status, body: { error: preempt.error } };
  }

  // ② createOrder 호출
  const { awardKey, rfqData, vendorName, targetQuote } = preempt;
  const userBranch = userData?.branch_id || userData?.branch || null;
  const branchId = (userBranch && String(userBranch).trim()) || '본사';

  const items = (rfqData.items || []).map((it) => {
    const qLine = targetQuote.lines.find((l) => l.item_id.trim() === it.item_id.trim());
    const price = qLine ? qLine.unit_price : 0;
    const qty = typeof it.quantity === 'number' && it.quantity > 0 ? it.quantity : 1;
    return {
      item_id: it.item_id.trim(),
      item_name: it.item_name || '품목',
      spec: it.spec,
      quantity: qty,
      price,
      total_price: Math.floor(price * qty),
    };
  });

  const poPayload = {
    idempotency_key: awardKey,
    vendor_id: trimmedVendorId,
    vendor_name: vendorName,
    branch_id: branchId,
    expected_date: expectedDate,
    items,
  };

  let poId: string;
  try {
    poId = await PurchaseService.createOrder(cc, poPayload as any, uid, {
      branchSource: { branch_uid: rfqData.branch_uid },
    });
  } catch (orderErr: any) {
    const errMsg = orderErr instanceof Error ? orderErr.message : String(orderErr);
    if (errMsg.includes('Idempotency collision')) {
      return {
        success: false,
        status: 409,
        body: { error: 'AWARD_UNCERTAIN', message: '이전 낙찰 시도에서 발주서가 이미 만들어졌을 수 있습니다. 발주 목록을 확인하세요.' },
      };
    }

    await rfqRef.update({
      status: 'OPEN',
      award_key: null,
      converting_at: null,
      converting_by: null,
      updated_at: toKstDateTimeString(),
    });

    const errStatus =
      typeof orderErr?.status === 'number'
        ? orderErr.status
        : typeof orderErr?.statusCode === 'number'
        ? orderErr.statusCode
        : errMsg.includes('부실거래처 차단')
        ? 400
        : 500;

    if (errStatus >= 400 && errStatus < 500) {
      return { success: false, status: errStatus, body: { error: errMsg || '발주 생성 실패' } };
    }
    return { success: false, status: 500, body: { error: '서버 오류가 발생했습니다.' } };
  }

  // ③ 성공 시 tx
  await db.runTransaction(async (tx) => {
    const now = toKstDateTimeString();
    tx.update(rfqRef, {
      status: 'AWARDED',
      po_id: poId,
      awarded_vendor_id: trimmedVendorId,
      award_reason: reason ? reason.trim() : null,
      awarded_at: now,
      awarded_by: uid,
      updated_at: now,
    });
    if (rfqData.pr_id) {
      const prRef = db.collection('Companies').doc(cc).collection('PurchaseRequests').doc(rfqData.pr_id);
      tx.update(prRef, { status: 'AWARDED', po_id: poId, updated_at: now });
    }
  });

  return { success: true, status: 200, body: { success: true, poId } };
}
