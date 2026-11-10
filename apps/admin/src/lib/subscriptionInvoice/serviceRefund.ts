import { adminDb } from '@/lib/firebase-admin';
import { getSupplierInvoiceFields, supplierNotConfigured } from './supplierInfo';
import {
  SubscriptionInvoiceDoc,
  SubscriptionInvoiceStatus,
  IssueSubscriptionResult,
} from './types';
import {
  calculateSubscriptionTax,
  getKstDateString,
  getSubscriptionMgtKey,
  getSubscriptionInvoiceDocId,
} from './calculation';
import {
  getPopbillConfigStatus,
  getPopbillInvoiceInfo,
  requestPopbillIssue,
} from './popbillClient';
import { cleanUndefined, isPopbillDuplicate, type ServiceDeps } from './serviceUtils';

export async function issueRefundAmendmentInvoice(
  payment_id: string,
  opts?: { refund_amount?: number; actor?: string; reason?: string; modify_code?: number; refund_seq?: number },
  deps?: ServiceDeps
): Promise<IssueSubscriptionResult> {
  const db = deps?.db || adminDb;
  const actor = opts?.actor || 'SYSTEM';
  const now = new Date().toISOString();

  const origSnap = await db.collection('SubscriptionInvoices').doc(payment_id).get();
  if (!origSnap.exists) return { ok: false, invoice_id: payment_id, status: 'FAILED', code: 'ORIGINAL_NOT_FOUND' };
  const orig: SubscriptionInvoiceDoc = origSnap.data();
  if (orig.status !== 'ISSUED') return { ok: false, invoice_id: payment_id, status: 'FAILED', code: 'ORIGINAL_NOT_ISSUED' };

  const origAmount = Math.abs(orig.amount);

  // 기존 환불 내역들 조회 및 누적 환불액 계산
  let currentSeq = opts?.refund_seq || 1;
  let totalIssuedRefund = 0;
  let exRefundDoc: any = null;

  if (opts?.refund_seq) {
    const rId = getSubscriptionInvoiceDocId(payment_id, 'MODIFY', opts.refund_seq);
    const rSnap = await db.collection('SubscriptionInvoices').doc(rId).get();
    if (rSnap.exists) {
      exRefundDoc = rSnap.data();
      if (exRefundDoc.status === 'ISSUED') {
        return { ok: true, invoice_id: rId, status: 'ISSUED', message: 'Already issued' };
      }
    }
  } else {
    for (let s = 1; s <= 20; s++) {
      const docId = getSubscriptionInvoiceDocId(payment_id, 'MODIFY', s);
      const snap = await db.collection('SubscriptionInvoices').doc(docId).get();
      if (!snap.exists) {
        if (!exRefundDoc) {
          currentSeq = s;
        }
        break;
      }
      const data = snap.data();
      if (data.status === 'ISSUED') {
        totalIssuedRefund += Math.abs(data.amount || 0);
        currentSeq = s + 1;
      } else {
        currentSeq = s;
        exRefundDoc = data;
        break;
      }
    }
  }

  if (totalIssuedRefund >= origAmount && opts?.refund_amount === undefined) {
    const lastRefundId = getSubscriptionInvoiceDocId(payment_id, 'MODIFY', Math.max(1, currentSeq - 1));
    return { ok: true, invoice_id: lastRefundId, status: 'ISSUED', message: 'Already issued' };
  }

  const refund_id = getSubscriptionInvoiceDocId(payment_id, 'MODIFY', currentSeq);
  const refundRef = db.collection('SubscriptionInvoices').doc(refund_id);
  const exRefund = await refundRef.get();
  const existingRefundData = exRefund.exists ? exRefund.data() : exRefundDoc;

  if (existingRefundData && existingRefundData.status === 'ISSUED') {
    return { ok: true, invoice_id: refund_id, status: 'ISSUED', message: 'Already issued' };
  }

  const supplierFields = getSupplierInvoiceFields(deps?.env);
  if (!supplierFields) return supplierNotConfigured(refund_id);

  let targetRefundAmount: number;
  if (opts?.refund_amount !== undefined) {
    targetRefundAmount = Math.abs(opts.refund_amount);
  } else if (existingRefundData?.amount !== undefined) {
    targetRefundAmount = Math.abs(existingRefundData.amount);
  } else {
    targetRefundAmount = origAmount - totalIssuedRefund;
  }

  if (totalIssuedRefund + targetRefundAmount > origAmount) {
    return {
      ok: false, invoice_id: refund_id, status: 'FAILED', code: 'INVALID_REFUND_AMOUNT',
      message: `누적 환불 금액(${totalIssuedRefund + targetRefundAmount}원)은 원 결제 금액(${origAmount}원)을 초과할 수 없습니다.`,
    };
  }

  const org_nts_confirm_no = orig.nts_confirm_no;
  if (!org_nts_confirm_no) {
    return {
      ok: false, invoice_id: refund_id, status: 'FAILED', code: 'MISSING_ORIGINAL_CONFIRM_NO',
      message: '원발행 건의 국세청 승인번호가 없습니다.',
    };
  }

  const refund_amount = -targetRefundAmount;
  const { supply, vat, total } = calculateSubscriptionTax(refund_amount);
  const modify_code = opts?.modify_code ?? existingRefundData?.modify_code ?? (Math.abs(refund_amount) < origAmount ? 2 : 4);

  const popbillStatus = await getPopbillConfigStatus(deps);
  if (!popbillStatus.configured) {
    const unconfDoc: SubscriptionInvoiceDoc = {
      ...orig, ...supplierFields, invoice_id: refund_id, amount: total, supply, vat,
      status: 'PROVIDER_NOT_CONFIGURED', issue_type: 'MODIFY', modify_code, refund_seq: currentSeq,
      org_nts_confirm_no,
      history: [{ timestamp: now, action: 'WAITING_PROVIDER_CONFIG', actor, note: '환불 수정발행 대기' }],
      created_at: now, updated_at: now,
    };
    await refundRef.set(cleanUndefined(unconfDoc), { merge: true });
    return { ok: false, invoice_id: refund_id, status: 'PROVIDER_NOT_CONFIGURED' };
  }

  const mgt_key = getSubscriptionMgtKey(payment_id, 'MODIFY', 'MODIFY', currentSeq);

  // 결과 불명 / 재시도 건은 팝빌 조회를 먼저 수행하여 기발행 여부 확정
  const exRefundData = exRefund.exists ? exRefund.data() : exRefundDoc;
  if (exRefundData && (exRefundData.status === 'PENDING' || exRefundData.status === 'FAILED' || (exRefundData.issue_attempt || 0) > 0)) {
    try {
      const info = await getPopbillInvoiceInfo(mgt_key, popbillStatus, deps, supplierFields.supplier_corp_num);
      if (info.ok && typeof info.stateCode === 'number' && info.stateCode >= 300 && info.stateCode < 400) {
        const confirmedRefundDoc: SubscriptionInvoiceDoc = {
          ...orig,
          ...exRefundData,
          ...supplierFields,
          invoice_id: refund_id,
          amount: total,
          supply,
          vat,
          status: 'ISSUED',
          issue_type: 'MODIFY',
          modify_code,
          refund_seq: currentSeq,
          mgt_key,
          org_nts_confirm_no,
          nts_confirm_no: info.ntsConfirmNum || exRefundData?.nts_confirm_no,
          nts_status: 'WAITING',
          last_error: null,
          history: [...(exRefundData?.history || []), { timestamp: now, action: 'ISSUED', actor, note: '팝빌 조회 결과로 수정발행 확정' }],
          updated_at: now,
        };
        await refundRef.set(cleanUndefined(confirmedRefundDoc), { merge: true });
        return { ok: true, invoice_id: refund_id, status: 'ISSUED', invoice: confirmedRefundDoc };
      }
    } catch {}
  }

  let write_date: string;
  if (modify_code === 1) {
    const origPaidAt = orig.created_at || orig.updated_at;
    const origDate = origPaidAt ? new Date(origPaidAt) : new Date();
    write_date = getKstDateString(isNaN(origDate.getTime()) ? new Date() : origDate);
  } else {
    write_date = getKstDateString();
  }
  let popRes = await requestPopbillIssue({
    mgt_key, write_date, total_amount: total, supply_amount: supply, tax_amount: vat,
    buyer_corp_num: orig.buyer_corp_num || '', buyer_corp_name: orig.buyer_corp_name || '',
    buyer_ceo_name: orig.buyer_ceo_name || '', buyer_addr: orig.buyer_addr, buyer_email: orig.buyer_email,
    ...supplierFields, issue_type: 'MODIFY', modify_code,
    org_nts_confirm_no,
  }, popbillStatus, deps);

  if (isPopbillDuplicate(popRes)) {
    try {
      const info = await getPopbillInvoiceInfo(mgt_key, popbillStatus, deps, supplierFields.supplier_corp_num);
      if (info.ok && typeof info.stateCode === 'number' && info.stateCode >= 300 && info.stateCode < 400) {
        popRes = {
          ok: true,
          code: 'CONFIRMED_VIA_QUERY',
          nts_confirm_no: info.ntsConfirmNum,
        };
      }
    } catch {}
  }

  const status: SubscriptionInvoiceStatus = popRes.ok ? 'ISSUED' : 'FAILED';
  const refundDoc: SubscriptionInvoiceDoc = {
    ...orig,
    ...supplierFields,
    invoice_id: refund_id,
    amount: total,
    supply,
    vat,
    status,
    issue_type: 'MODIFY',
    modify_code,
    refund_seq: currentSeq,
    mgt_key,
    org_nts_confirm_no,
    nts_confirm_no: popRes.nts_confirm_no,
    nts_status: popRes.ok ? 'WAITING' : 'NOT_TARGET',
    last_error: popRes.ok ? null : (popRes.message || popRes.code || '발행 실패'),
    history: [
      ...(exRefundData?.history || []),
      { timestamp: now, action: status, actor, note: `환불 수정발행 ${status} (차수: ${currentSeq}, 사유: ${modify_code})` },
    ],
    created_at: existingRefundData?.created_at || now,
    updated_at: now,
  };

  await refundRef.set(cleanUndefined(refundDoc), { merge: true });
  return {
    ok: popRes.ok,
    invoice_id: refund_id,
    status,
    code: popRes.code,
    message: popRes.message,
    invoice: refundDoc,
  };
}
