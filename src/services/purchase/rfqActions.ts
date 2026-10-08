import type { Firestore } from 'firebase-admin/firestore';
import { toKstDateTimeString } from '@/lib/kst';
import { validateQuoteLines, type SubmitQuoteInput } from '@/lib/purchase/rfq.schema';
import { RfqError, type RfqDoc, type QuoteDoc } from './rfqTypes';

export async function submitQuote(params: {
  db: Firestore;
  company_code: string;
  rfq_id: string;
  payload: SubmitQuoteInput;
  uid: string;
  tx?: any;
}): Promise<QuoteDoc> {
  const { db, company_code, rfq_id, payload, uid } = params;

  const runner = async (tx: any) => {
    const rfqRef = db.collection('Companies').doc(company_code).collection('RFQs').doc(rfq_id);
    const rfqSnap = await tx.get(rfqRef);
    if (!rfqSnap.exists) {
      throw new RfqError('RFQ를 찾을 수 없습니다.', 404, 'RFQ_NOT_FOUND');
    }
    const rfq = rfqSnap.data() as RfqDoc;
    if (rfq.status !== 'OPEN') {
      throw new RfqError('OPEN 상태의 RFQ에만 견적을 입력할 수 있습니다.', 409, 'RFQ_NOT_OPEN');
    }

    const vendorId = payload.vendor_id.trim();
    const isVendorInRfq = (rfq.vendors || []).some((v) => v.vendor_id === vendorId);
    if (!isVendorInRfq) {
      throw new RfqError('RFQ에 지정되지 않은 거래처입니다.', 400, 'VENDOR_NOT_IN_RFQ');
    }

    const valResult = validateQuoteLines(rfq.items || [], payload.lines, { strictOneToOne: true });
    if (!valResult.success) {
      throw new RfqError(valResult.error || '견적 품목이 RFQ 품목과 일치하지 않습니다.', 400, 'INVALID_QUOTE_LINES');
    }

    const rfqItemMap = new Map<string, number>();
    for (const it of rfq.items || []) {
      rfqItemMap.set(it.item_id.trim(), typeof it.quantity === 'number' && it.quantity > 0 ? it.quantity : 1);
    }
    let total_amount = 0;
    for (const line of payload.lines) {
      const qty = rfqItemMap.get(line.item_id.trim()) ?? 1;
      total_amount += line.unit_price * qty;
    }

    const quoteRef = rfqRef.collection('Quotes').doc(vendorId);
    const quoteSnap = await tx.get(quoteRef);
    const revision = quoteSnap.exists ? ((quoteSnap.data()?.revision || 0) + 1) : 1;
    const now = toKstDateTimeString();

    const quoteDoc: QuoteDoc = {
      vendor_id: vendorId,
      lines: payload.lines,
      total_amount,
      valid_until: payload.valid_until || null,
      memo: payload.memo || '',
      revision,
      entered_by: uid,
      entered_at: now,
    };

    tx.set(quoteRef, quoteDoc);
    return quoteDoc;
  };

  if (params.tx) {
    return runner(params.tx);
  }
  return db.runTransaction((t) => runner(t));
}

export async function cancelRfq(params: {
  db: Firestore;
  company_code: string;
  rfq_id: string;
  uid: string;
  tx?: any;
}): Promise<void> {
  const { db, company_code, rfq_id, uid } = params;

  const runner = async (tx: any) => {
    const rfqRef = db.collection('Companies').doc(company_code).collection('RFQs').doc(rfq_id);
    const rfqSnap = await tx.get(rfqRef);
    if (!rfqSnap.exists) {
      throw new RfqError('RFQ를 찾을 수 없습니다.', 404, 'RFQ_NOT_FOUND');
    }
    const rfqData = rfqSnap.data() as RfqDoc;
    if (rfqData.status === 'AWARDING' || rfqData.status === 'AWARDED') {
      throw new RfqError('낙찰 진행 중이거나 이미 낙찰된 RFQ는 취소할 수 없습니다.', 409, 'CANNOT_CANCEL_AWARDED');
    }
    if (rfqData.status !== 'OPEN') {
      throw new RfqError('OPEN 상태의 RFQ만 취소할 수 있습니다.', 409, 'CANNOT_CANCEL_NON_OPEN');
    }

    const prRef = db.collection('Companies').doc(company_code).collection('PurchaseRequests').doc(rfqData.pr_id);
    const prSnap = await tx.get(prRef);
    const now = toKstDateTimeString();

    if (prSnap.exists) {
      tx.update(prRef, {
        status: 'APPROVED',
        rfq_id: null,
        updated_at: now,
      });
    }

    tx.update(rfqRef, {
      status: 'CANCELED',
      canceled_at: now,
      canceled_by: uid,
      updated_at: now,
    });
  };

  if (params.tx) {
    return runner(params.tx);
  }
  return db.runTransaction((t) => runner(t));
}
