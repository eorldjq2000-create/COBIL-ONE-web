import { adminDb } from '@/lib/firebase-admin';
import {
  calculateSubscriptionTax,
  getSubscriptionInvoiceDocId,
  getSubscriptionMgtKey,
  getKstDateString,
  isPaymentRefundedOrCancelled,
} from './calculation';
import { COBIL_SUPPLIER_INFO } from './supplierInfo';
import { getPopbillConfigStatus, requestPopbillIssue, getPopbillInvoiceInfo } from './popbillClient';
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
  nowMs?: () => number;
}

function isPopbillDuplicate(res: { ok: boolean; code?: string; message?: string }): boolean {
  if (res.ok) return false;
  const msg = String(res.message || '');
  const code = String(res.code || '');
  return code === 'DUPLICATE' || code === '-12000005' || msg.includes('중복') || msg.includes('이미');
}

export function cleanUndefined<T extends Record<string, any>>(obj: T): T {
  const result: any = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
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
      status: 'PROVIDER_NOT_CONFIGURED', issue_type: 'NORMAL',
      buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
      supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
      supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
      supplier_email: COBIL_SUPPLIER_INFO.email, issue_attempt: existing.issue_attempt || 0,
      last_error: '팝빌 연동 키 미설정',
      history: [...history, { timestamp: now, action: 'WAITING_PROVIDER_CONFIG', actor, note: '팝빌 키 미설정 대기' }],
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
    status: nextStatus, issue_type: 'NORMAL', mgt_key, nts_status: popRes.ok ? 'WAITING' : 'FAILED',
    nts_confirm_no: popRes.nts_confirm_no || existing.nts_confirm_no,
    buyer_corp_num, buyer_corp_name, buyer_ceo_name, buyer_addr, buyer_email,
    supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
    supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
    supplier_email: COBIL_SUPPLIER_INFO.email, issue_attempt: attempt,
    last_error: popRes.ok ? null : (popRes.message || '발행 오류'),
    history: [...history, { timestamp: now, action: nextStatus, actor, note: popRes.message }],
    created_at: existing.created_at || now, updated_at: now,
  };
  await invRef.set(cleanUndefined(finalDoc), { merge: true });
  return { ok: popRes.ok, invoice_id: payment_id, status: nextStatus, invoice: finalDoc };
}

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
      ...orig, invoice_id: refund_id, amount: total, supply, vat,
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
      const info = await getPopbillInvoiceInfo(mgt_key, popbillStatus, deps, COBIL_SUPPLIER_INFO.corp_num);
      if (info.ok && typeof info.stateCode === 'number' && info.stateCode >= 300 && info.stateCode < 400) {
        const confirmedRefundDoc: SubscriptionInvoiceDoc = {
          ...orig,
          ...exRefundData,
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
    supplier_corp_num: COBIL_SUPPLIER_INFO.corp_num, supplier_corp_name: COBIL_SUPPLIER_INFO.corp_name,
    supplier_ceo_name: COBIL_SUPPLIER_INFO.ceo_name, supplier_addr: COBIL_SUPPLIER_INFO.addr,
    supplier_email: COBIL_SUPPLIER_INFO.email, issue_type: 'MODIFY', modify_code,
    org_nts_confirm_no,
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

  const status: SubscriptionInvoiceStatus = popRes.ok ? 'ISSUED' : 'FAILED';
  const refundDoc: SubscriptionInvoiceDoc = {
    ...orig, invoice_id: refund_id, amount: total, supply, vat, status, issue_type: 'MODIFY', modify_code,
    refund_seq: currentSeq,
    mgt_key, org_nts_confirm_no, nts_confirm_no: popRes.nts_confirm_no,
    nts_status: popRes.ok ? 'WAITING' : 'FAILED', last_error: popRes.ok ? null : popRes.message,
    history: [{ timestamp: now, action: status, actor, note: opts?.reason || '환불 수정발행' }],
    created_at: now, updated_at: now,
  };
  await refundRef.set(cleanUndefined(refundDoc), { merge: true });
  return { ok: popRes.ok, invoice_id: refund_id, status, invoice: refundDoc };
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
