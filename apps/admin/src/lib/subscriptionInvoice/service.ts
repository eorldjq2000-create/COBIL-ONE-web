import { adminDb } from '@/lib/firebase-admin';
import {
  calculateSubscriptionTax,
  getSubscriptionMgtKey,
  getKstDateString,
  isPaymentRefundedOrCancelled,
} from './calculation';
import { COBIL_SUPPLIER_INFO } from './supplierInfo';
import {
  getPopbillConfigStatus,
  requestPopbillIssue,
  getPopbillInvoiceInfo,
} from './popbillClient';
import {
  SubscriptionInvoiceDoc,
  SubscriptionInvoiceStatus,
  IssueSubscriptionResult,
  SubscriptionInvoiceHistoryItem,
} from './types';
import {
  cleanUndefined,
  isPopbillDuplicate,
  type ServiceDeps,
} from './serviceUtils';
import { issueRefundAmendmentInvoice } from './serviceRefund';

export {
  cleanUndefined,
  isPopbillDuplicate,
  type ServiceDeps,
  issueRefundAmendmentInvoice,
};

export async function issueSubscriptionInvoice(
  payment_id: string,
  opts?: { actor?: string; force?: boolean },
  deps?: ServiceDeps
): Promise<IssueSubscriptionResult> {
  const db = deps?.db || adminDb;
  const actor = opts?.actor || 'SYSTEM';
  const now = new Date().toISOString();

  const pDoc = await db.collection('payments').doc(payment_id).get();
  if (!pDoc.exists) {
    return { ok: false, invoice_id: payment_id, status: 'FAILED', code: 'PAYMENT_NOT_FOUND' };
  }
  const pData = pDoc.data() || {};
  if (isPaymentRefundedOrCancelled(pData)) {
    return {
      ok: false, invoice_id: payment_id, status: 'FAILED', code: 'PAYMENT_REFUNDED',
      message: '환불 또는 취소된 결제는 세금계산서를 발행할 수 없습니다.',
    };
  }

  const invRef = db.collection('SubscriptionInvoices').doc(payment_id);
  const existingSnap = await invRef.get();
  const existing: Partial<SubscriptionInvoiceDoc> = existingSnap.exists ? existingSnap.data() : {};
  if (existingSnap.exists && existing.status === 'ISSUED') {
    if (opts?.force) {
      return {
        ok: false, invoice_id: payment_id, status: 'ISSUED', code: 'ALREADY_ISSUED',
        httpStatus: 409, message: '이미 발행 완료된 세금계산서입니다.',
      };
    }
    return { ok: true, invoice_id: payment_id, status: 'ISSUED', message: 'Already issued' };
  }

  const company_code = pData.company_code;
  const user_id = pData.user_id;
  const amount = Number(pData.amount) || 0;
  const compSnap = await db.collection('Companies').doc(company_code).get();
  const cData = compSnap.exists ? compSnap.data() || {} : {};
  const buyer_corp_num = String(cData.business_number || cData.biz_no || cData.corp_num || '').replace(/[^0-9]/g, '');
  const buyer_corp_name = cData.company_name || cData.corp_name || '';
  const buyer_ceo_name = cData.ceo_name || cData.ceo || '';
  const buyer_addr = cData.address || cData.addr || '';
  const buyer_email = cData.tax_email || cData.master_email || cData.email || '';

  const { supply, vat, total } = calculateSubscriptionTax(amount);
  const history: SubscriptionInvoiceHistoryItem[] = existing.history || [];

  if (!buyer_corp_num || buyer_corp_num.length < 10) {
    const blockedDoc: SubscriptionInvoiceDoc = {
      invoice_id: payment_id, payment_id, company_code, user_id, amount: total, supply, vat,
      status: 'BLOCKED_NO_BIZINFO', issue_type: 'NORMAL',
      supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
      supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
      supplier_email: COBIL_SUPPLIER_INFO.email, issue_attempt: existing.issue_attempt || 0,
      last_error: '고객사 사업자등록번호 누락',
      history: [...history, { timestamp: now, action: 'BLOCKED_NO_BIZINFO', actor, note: '사업자번호 미등록' }],
      created_at: existing.created_at || now, updated_at: now,
    };
    await invRef.set(cleanUndefined(blockedDoc), { merge: true });
    return { ok: false, invoice_id: payment_id, status: 'BLOCKED_NO_BIZINFO', message: '사업자등록번호 누락' };
  }

  const popbillStatus = await getPopbillConfigStatus(deps);
  if (!popbillStatus.configured) {
    const unconfDoc: SubscriptionInvoiceDoc = {
      invoice_id: payment_id, payment_id, company_code, user_id, amount: total, supply, vat,
      status: 'PROVIDER_NOT_CONFIGURED', issue_type: 'NORMAL', issue_attempt: existing.issue_attempt || 0,
      buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
      supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
      supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
      supplier_email: COBIL_SUPPLIER_INFO.email,
      history: [...history, { timestamp: now, action: 'WAITING_PROVIDER_CONFIG', actor, note: '팝빌 키 미설정' }],
      created_at: existing.created_at || now, updated_at: now,
    };
    await invRef.set(cleanUndefined(unconfDoc), { merge: true });
    return { ok: false, invoice_id: payment_id, status: 'PROVIDER_NOT_CONFIGURED', message: '팝빌 키 미설정' };
  }

  const attempt = (existing.issue_attempt || 0) + 1;
  const mgt_key = getSubscriptionMgtKey(payment_id, 'NORMAL');

  // 결과 불명(PENDING/재시도) 건은 팝빌 조회를 먼저 수행하여 기발행 여부 확정
  if (existingSnap.exists && (existing.status === 'PENDING' || (existing.issue_attempt || 0) > 0)) {
    try {
      const info = await getPopbillInvoiceInfo(mgt_key, popbillStatus, deps);
      if (info.ok && typeof info.stateCode === 'number' && info.stateCode >= 300 && info.stateCode < 400) {
        const confirmedDoc: SubscriptionInvoiceDoc = {
          invoice_id: payment_id, payment_id, company_code, user_id, amount: total, supply, vat,
          status: 'ISSUED', issue_type: 'NORMAL', mgt_key, nts_status: 'WAITING',
          nts_confirm_no: info.ntsConfirmNum || existing.nts_confirm_no,
          buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
          supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
          supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
          supplier_email: COBIL_SUPPLIER_INFO.email, issue_attempt: attempt,
          last_error: null,
          history: [...history, { timestamp: now, action: 'ISSUED', actor, note: '팝빌 조회 결과로 기발행 확정' }],
          created_at: existing.created_at || now, updated_at: now,
        };
        await invRef.set(cleanUndefined(confirmedDoc), { merge: true });
        return { ok: true, invoice_id: payment_id, status: 'ISSUED', invoice: confirmedDoc };
      }
    } catch {
      // 조회 실패 시 발행 시도 계속 진행
    }
  }

  const paidAtRaw = pData.paid_at || pData.paidAt || pData.created_at;
  const paidDate = paidAtRaw ? new Date(paidAtRaw) : new Date();
  const write_date = getKstDateString(isNaN(paidDate.getTime()) ? new Date() : paidDate);
  let popRes = await requestPopbillIssue({
    mgt_key, write_date, total_amount: total, supply_amount: supply, tax_amount: vat,
    buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
    supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
    supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
    supplier_email: COBIL_SUPPLIER_INFO.email,
  }, popbillStatus, deps);

  if (isPopbillDuplicate(popRes)) {
    try {
      const info = await getPopbillInvoiceInfo(mgt_key, popbillStatus, deps, COBIL_SUPPLIER_INFO.corp_num);
      if (info.ok && typeof info.stateCode === 'number' && info.stateCode >= 300 && info.stateCode < 400) {
        popRes = {
          ok: true,
          code: 'CONFIRMED_VIA_QUERY',
          nts_confirm_no: info.ntsConfirmNum,
        };
      }
    } catch {}
  }

  const nextStatus: SubscriptionInvoiceStatus = popRes.ok ? 'ISSUED' : attempt >= 3 ? 'FAILED' : 'PENDING';
  const finalDoc: SubscriptionInvoiceDoc = {
    invoice_id: payment_id, payment_id, company_code, user_id, amount: total, supply, vat,
    status: nextStatus, issue_type: 'NORMAL', mgt_key,
    nts_confirm_no: popRes.nts_confirm_no,
    nts_status: popRes.ok ? 'WAITING' : 'NOT_TARGET',
    buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
    supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
    supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
    supplier_email: COBIL_SUPPLIER_INFO.email, issue_attempt: attempt,
    last_error: popRes.ok ? null : (popRes.message || popRes.code || '발행 실패'),
    history: [...history, { timestamp: now, action: nextStatus, actor, note: `발행 ${nextStatus} (시도: ${attempt})` }],
    created_at: existing.created_at || now, updated_at: now,
  };

  await invRef.set(cleanUndefined(finalDoc), { merge: true });
  return {
    ok: popRes.ok,
    invoice_id: payment_id,
    status: nextStatus,
    code: popRes.code,
    message: popRes.message,
    invoice: finalDoc,
  };
}

export async function retrySubscriptionInvoice(invoice_id: string, actor?: string, deps?: ServiceDeps) {
  const db = deps?.db || adminDb;
  const snap = await db.collection('SubscriptionInvoices').doc(invoice_id).get();
  if (!snap.exists) return { ok: false, code: 'NOT_FOUND', status: 'FAILED' as SubscriptionInvoiceStatus, httpStatus: 404 };
  const doc: SubscriptionInvoiceDoc = snap.data();
  if (doc.status === 'ISSUED') {
    return {
      ok: false, code: 'ALREADY_ISSUED', status: 'ISSUED' as SubscriptionInvoiceStatus,
      httpStatus: 409, message: '이미 발행 완료된 세금계산서입니다.',
    };
  }
  return doc.issue_type === 'MODIFY'
    ? issueRefundAmendmentInvoice(doc.payment_id, {
        actor,
        refund_amount: Math.abs(doc.amount),
        modify_code: doc.modify_code,
        refund_seq: doc.refund_seq,
        reason: doc.history?.[doc.history.length - 1]?.note,
      }, deps)
    : issueSubscriptionInvoice(doc.payment_id, { force: true, actor }, deps);
}
