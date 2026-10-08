import type { Firestore } from 'firebase-admin/firestore';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { docBranchUid } from '@/lib/branch/docBranch';
import { toKstDateTimeString } from '@/lib/kst';
import { canOpenRfq } from '@/lib/purchase/requisitionStatus';
import type { CreateRfqInput } from '@/lib/purchase/rfq.schema';
import type { PurchaseRequestDoc } from './requisitionTypes';
import {
  RfqError,
  type RfqStatus,
  type RfqVendor,
  type RfqDoc,
  type QuoteDoc,
  type QuoteLine,
} from './rfqTypes';

export {
  RfqError,
  type RfqStatus,
  type RfqVendor,
  type RfqDoc,
  type QuoteDoc,
  type QuoteLine,
} from './rfqTypes';

export { getRfqById, listRfqs } from './rfqQuery';
export { submitQuote, cancelRfq } from './rfqActions';

export async function createRfq(params: {
  db: Firestore;
  company_code: string;
  idempotencyKey: string;
  payload: CreateRfqInput;
  user: any;
  uid: string;
  tx?: any;
}): Promise<{ rfq: RfqDoc; idempotent: boolean }> {
  const { db, company_code, idempotencyKey, payload, user, uid } = params;
  const docId = `RFQ_${idempotencyKey}`;

  const runner = async (tx: any) => {
    const rfqRef = db.collection('Companies').doc(company_code).collection('RFQs').doc(docId);
    const rfqSnap = await tx.get(rfqRef);
    if (rfqSnap.exists) {
      const data = rfqSnap.data() as RfqDoc;
      return { rfq: { ...data, id: rfqSnap.id }, idempotent: true };
    }

    const prRef = db.collection('Companies').doc(company_code).collection('PurchaseRequests').doc(payload.pr_id);
    const prSnap = await tx.get(prRef);
    if (!prSnap.exists) {
      throw new RfqError('구매요청서를 찾을 수 없습니다.', 404, 'PR_NOT_FOUND');
    }
    const prData = prSnap.data() as PurchaseRequestDoc;
    if (prData.rfq_id) {
      throw new RfqError('이미 RFQ가 생성된 구매요청서입니다.', 409, 'PR_ALREADY_HAS_RFQ');
    }
    if (!prData.approval_id) {
      throw new RfqError('승인된 구매요청서만 RFQ를 열 수 있습니다.', 400, 'APPROVAL_REQUIRED');
    }

    const appRef = db.collection('Companies').doc(company_code).collection('Approvals').doc(prData.approval_id);
    const appSnap = await tx.get(appRef);
    const appData = appSnap.exists ? appSnap.data() : null;
    if (!canOpenRfq(prData as any, appData)) {
      throw new RfqError('승인된 구매요청서만 RFQ를 열 수 있습니다.', 400, 'CANNOT_OPEN_RFQ');
    }

    const enrichedVendors: RfqVendor[] = [];
    for (const v of payload.vendors) {
      const vId = v.vendor_id ? v.vendor_id.trim() : '';
      if (!vId) {
        throw new RfqError('거래처 ID가 비어있습니다.', 400, 'INVALID_VENDOR_ID');
      }
      const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(vId);
      const clientSnap = await tx.get(clientRef);
      if (!clientSnap.exists || clientSnap.data()?.is_deleted === true) {
        throw new RfqError(`거래처를 찾을 수 없습니다: ${vId}`, 400, 'CLIENT_NOT_FOUND');
      }
      const clientData = clientSnap.data();
      if (clientData?.company_code && clientData.company_code !== company_code) {
        throw new RfqError(`거래처를 찾을 수 없습니다: ${vId}`, 400, 'CLIENT_NOT_FOUND');
      }
      const serverName = (clientData?.client_name || clientData?.name || '') as string;
      enrichedVendors.push({ vendor_id: vId, vendor_name: serverName });
    }

    const rfq_number = await generateDocNumber({ company_code, prefix: 'RFQ' });
    const branch_uid = docBranchUid({ source: prData, actor: user });
    const now = toKstDateTimeString();

    const newRfq: RfqDoc = {
      id: docId,
      rfq_number,
      pr_id: payload.pr_id,
      title: payload.title || `${prData.title || '구매요청'} - RFQ`,
      items: prData.items || [],
      vendors: enrichedVendors,
      due_date: payload.due_date,
      status: 'OPEN',
      award_key: null,
      awarded_vendor_id: null,
      award_reason: null,
      po_id: null,
      branch_uid,
      created_by: uid,
      created_at: now,
    };

    tx.update(prRef, {
      status: 'RFQ_OPEN',
      rfq_id: docId,
      updated_at: now,
    });
    tx.set(rfqRef, newRfq);

    return { rfq: newRfq, idempotent: false };
  };

  if (params.tx) {
    return runner(params.tx);
  }
  return db.runTransaction((t) => runner(t));
}
