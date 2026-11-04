import { adminDb } from '@/lib/firebase-admin';
import { calculateSubscriptionTax, getSubscriptionInvoiceDocId, getSubscriptionMgtKey } from './calculation';
import { COBIL_SUPPLIER_INFO } from './supplierInfo';
import { getPopbillConfigStatus, requestPopbillIssue } from './popbillClient';
import {
  SubscriptionInvoiceDoc,
  SubscriptionInvoiceStatus,
  IssueSubscriptionResult,
  SubscriptionInvoiceHistoryItem,
} from './types';

export interface ServiceDeps {
  db?: any;
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
}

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
  const company_code = pData.company_code;
  const user_id = pData.user_id;
  const amount = Number(pData.amount) || 0;

  const invRef = db.collection('SubscriptionInvoices').doc(payment_id);
  const existingSnap = await invRef.get();
  const existing: Partial<SubscriptionInvoiceDoc> = existingSnap.exists ? existingSnap.data() : {};
  if (existingSnap.exists && existing.status === 'ISSUED' && !opts?.force) {
    return { ok: true, invoice_id: payment_id, status: 'ISSUED', message: 'Already issued' };
  }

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
    await invRef.set(blockedDoc, { merge: true });
    return { ok: false, invoice_id: payment_id, status: 'BLOCKED_NO_BIZINFO', message: '사업자등록번호 누락' };
  }

  const popbillStatus = await getPopbillConfigStatus(deps);
  if (!popbillStatus.configured) {
    const unconfDoc: SubscriptionInvoiceDoc = {
      invoice_id: payment_id, payment_id, company_code, user_id, amount: total, supply, vat,
      status: 'PROVIDER_NOT_CONFIGURED', issue_type: 'NORMAL',
      buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
      supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
      supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
      supplier_email: COBIL_SUPPLIER_INFO.email, issue_attempt: existing.issue_attempt || 0,
      last_error: '팝빌 연동 키 미설정',
      history: [...history, { timestamp: now, action: 'WAITING_PROVIDER_CONFIG', actor, note: '팝빌 키 미설정 대기' }],
      created_at: existing.created_at || now, updated_at: now,
    };
    await invRef.set(unconfDoc, { merge: true });
    return { ok: false, invoice_id: payment_id, status: 'PROVIDER_NOT_CONFIGURED', message: '팝빌 키 미설정' };
  }

  const attempt = (existing.issue_attempt || 0) + 1;
  const mgt_key = getSubscriptionMgtKey(payment_id, attempt, 'NORMAL');
  const write_date = now.slice(0, 10).replace(/-/g, '');
  const popRes = await requestPopbillIssue({
    mgt_key, write_date, total_amount: total, supply_amount: supply, tax_amount: vat,
    buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
    supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
    supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
    supplier_email: COBIL_SUPPLIER_INFO.email,
  }, popbillStatus, deps);

  const nextStatus: SubscriptionInvoiceStatus = popRes.ok ? 'ISSUED' : attempt >= 3 ? 'FAILED' : 'PENDING';
  const finalDoc: SubscriptionInvoiceDoc = {
    invoice_id: payment_id, payment_id, company_code, user_id, amount: total, supply, vat,
    status: nextStatus, issue_type: 'NORMAL', mgt_key, nts_status: popRes.ok ? 'WAITING' : 'FAILED',
    buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
    supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
    supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
    supplier_email: COBIL_SUPPLIER_INFO.email, issue_attempt: attempt,
    last_error: popRes.ok ? null : (popRes.message || '발행 오류'),
    history: [...history, { timestamp: now, action: nextStatus, actor, note: popRes.message }],
    created_at: existing.created_at || now, updated_at: now,
  };
  await invRef.set(finalDoc, { merge: true });
  return { ok: popRes.ok, invoice_id: payment_id, status: nextStatus, invoice: finalDoc };
}

export async function issueRefundAmendmentInvoice(
  payment_id: string,
  opts?: { refund_amount?: number; actor?: string; reason?: string },
  deps?: ServiceDeps
): Promise<IssueSubscriptionResult> {
  const db = deps?.db || adminDb;
  const actor = opts?.actor || 'SYSTEM';
  const now = new Date().toISOString();

  const origSnap = await db.collection('SubscriptionInvoices').doc(payment_id).get();
  if (!origSnap.exists) return { ok: false, invoice_id: payment_id, status: 'FAILED', code: 'ORIGINAL_NOT_FOUND' };
  const orig: SubscriptionInvoiceDoc = origSnap.data();
  if (orig.status !== 'ISSUED') return { ok: false, invoice_id: payment_id, status: 'FAILED', code: 'ORIGINAL_NOT_ISSUED' };

  const refund_id = getSubscriptionInvoiceDocId(payment_id, 'MODIFY');
  const refundRef = db.collection('SubscriptionInvoices').doc(refund_id);
  const exRefund = await refundRef.get();
  if (exRefund.exists && exRefund.data().status === 'ISSUED') {
    return { ok: true, invoice_id: refund_id, status: 'ISSUED', message: 'Already issued' };
  }

  const refund_amount = opts?.refund_amount ? -Math.abs(opts.refund_amount) : -Math.abs(orig.amount);
  const { supply, vat, total } = calculateSubscriptionTax(refund_amount);
  const popbillStatus = await getPopbillConfigStatus(deps);
  if (!popbillStatus.configured) {
    const unconfDoc: SubscriptionInvoiceDoc = {
      ...orig, invoice_id: refund_id, amount: total, supply, vat,
      status: 'PROVIDER_NOT_CONFIGURED', issue_type: 'MODIFY', modify_code: 1,
      history: [{ timestamp: now, action: 'WAITING_PROVIDER_CONFIG', actor, note: '환불 수정발행 대기' }],
      created_at: now, updated_at: now,
    };
    await refundRef.set(unconfDoc, { merge: true });
    return { ok: false, invoice_id: refund_id, status: 'PROVIDER_NOT_CONFIGURED' };
  }

  const mgt_key = getSubscriptionMgtKey(payment_id, 1, 'MODIFY');
  const write_date = now.slice(0, 10).replace(/-/g, '');
  const popRes = await requestPopbillIssue({
    mgt_key, write_date, total_amount: total, supply_amount: supply, tax_amount: vat,
    buyer_corp_num: orig.buyer_corp_num || '', buyer_corp_name: orig.buyer_corp_name || '',
    buyer_ceo_name: orig.buyer_ceo_name || '', buyer_addr: orig.buyer_addr, buyer_email: orig.buyer_email,
    supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
    supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
    supplier_email: COBIL_SUPPLIER_INFO.email, issue_type: 'MODIFY', modify_code: 1,
  }, popbillStatus, deps);

  const status: SubscriptionInvoiceStatus = popRes.ok ? 'ISSUED' : 'FAILED';
  const refundDoc: SubscriptionInvoiceDoc = {
    ...orig, invoice_id: refund_id, amount: total, supply, vat, status, issue_type: 'MODIFY', modify_code: 1,
    mgt_key, nts_status: popRes.ok ? 'WAITING' : 'FAILED', last_error: popRes.ok ? null : popRes.message,
    history: [{ timestamp: now, action: status, actor, note: opts?.reason || '환불 수정발행' }],
    created_at: now, updated_at: now,
  };
  await refundRef.set(refundDoc, { merge: true });
  return { ok: popRes.ok, invoice_id: refund_id, status, invoice: refundDoc };
}

export async function retrySubscriptionInvoice(invoice_id: string, actor?: string, deps?: ServiceDeps) {
  const db = deps?.db || adminDb;
  const snap = await db.collection('SubscriptionInvoices').doc(invoice_id).get();
  if (!snap.exists) return { ok: false, code: 'NOT_FOUND', status: 'FAILED' as SubscriptionInvoiceStatus };
  const doc: SubscriptionInvoiceDoc = snap.data();
  return doc.issue_type === 'MODIFY'
    ? issueRefundAmendmentInvoice(doc.payment_id, { actor }, deps)
    : issueSubscriptionInvoice(doc.payment_id, { force: true, actor }, deps);
}
