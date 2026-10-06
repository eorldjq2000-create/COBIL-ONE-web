import { Firestore, FieldValue } from 'firebase-admin/firestore';
import { decideRefund, judgeUnused, getRefundWindowEnd } from '@/lib/billing/refundEligibility';

export async function createSubscriptionRefundRequest(
  db: Firestore,
  company_code: string,
  uid: string,
  paymentId: string
) {
  const paymentRef = db.collection('payments').doc(paymentId);
  const reqRef = db.collection('SubscriptionRefundRequests').doc(paymentId);

  return db.runTransaction(async (tx) => {
    const pSnap = await tx.get(paymentRef);
    if (!pSnap.exists) {
      throw { status: 404, code: 'PAYMENT_NOT_FOUND' };
    }
    const pData = pSnap.data() || {};
    if (pData.company_code !== company_code) {
      throw { status: 404, code: 'PAYMENT_NOT_FOUND' };
    }

    const reqSnap = await tx.get(reqRef);
    if (reqSnap.exists) {
      const rData = reqSnap.data() || {};
      if (rData.status === 'REQUESTED' || rData.status === 'PG_REQUESTED') {
        return { alreadyExists: true, request: rData };
      }
    }

    if ((pData.amount || 0) === 0 && pData.credits_applied > 0) {
      throw { status: 409, code: 'NOT_PG_PAYMENT' };
    }

    const buyerType = pData.buyer_type || 'CONSUMER';
    const chargeKind = pData.charge_kind || 'INITIAL';
    const paidAt = pData.paid_at ? (pData.paid_at.toDate?.() || new Date(pData.paid_at)) : (pData.created_at?.toDate?.() || new Date(pData.created_at));
    const periodStart = pData.period_start ? (pData.period_start.toDate?.() || new Date(pData.period_start)) : paidAt;
    
    // from = max(결제 시각, 이용 기간 시작)
    const from = new Date(Math.max(paidAt.getTime(), periodStart.getTime()));
    
    const { unused, evidence } = await judgeUnused(db, company_code, from, chargeKind, pData.added_modules || []);
    const windowEnd = getRefundWindowEnd(from);
    
    const decision = decideRefund(buyerType, new Date(), windowEnd, unused);
    
    if (decision.rule === 'WINDOW_PASSED' || decision.rule === 'USED') {
      throw { status: 409, code: decision.rule, evidence };
    }

    const dueAt = new Date();
    dueAt.setDate(dueAt.getDate() + 3);

    const newReq: any = {
      company_code,
      payment_id: paymentId,
      amount: pData.amount || 0,
      credits_applied: pData.credits_applied || 0,
      paid_at: pData.paid_at || pData.created_at,
      window_ends_at: windowEnd,
      buyer_type: buyerType,
      rule: decision.rule,
      evidence: evidence,
      charge_kind: chargeKind,
      status: 'REQUESTED',
      requested_by: uid,
      requested_at: FieldValue.serverTimestamp(),
      due_at: dueAt,
      history: []
    };
    
    if (reqSnap.exists) {
      const prevData = reqSnap.data() || {};
      const history = prevData.history || [];
      history.unshift({ status: prevData.status, at: prevData.updated_at || new Date() });
      if (history.length > 5) history.length = 5;
      newReq.history = history;
      tx.update(reqRef, { ...newReq, updated_at: FieldValue.serverTimestamp() });
    } else {
      tx.create(reqRef, { ...newReq, updated_at: FieldValue.serverTimestamp() });
    }
    
    return { alreadyExists: false, request: newReq };
  });
}

export async function cancelSubscriptionRefundRequest(
  db: Firestore,
  company_code: string,
  uid: string,
  paymentId: string
) {
  const reqRef = db.collection('SubscriptionRefundRequests').doc(paymentId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) throw { status: 404, code: 'NOT_FOUND' };
    const data = snap.data() || {};
    if (data.company_code !== company_code) throw { status: 404, code: 'NOT_FOUND' };
    if (data.status !== 'REQUESTED') throw { status: 409, code: 'CANNOT_CANCEL' };
    
    const history = data.history || [];
    history.unshift({ status: data.status, at: data.updated_at || new Date() });
    if (history.length > 5) history.length = 5;
    
    tx.update(reqRef, {
      status: 'CANCELLED',
      updated_at: FieldValue.serverTimestamp(),
      cancelled_by: uid,
      history
    });
    
    return true;
  });
}

export async function listSubscriptionRefundRequests(
  db: Firestore,
  company_code: string
) {
  const snap = await db.collection('SubscriptionRefundRequests')
    .where('company_code', '==', company_code)
    .orderBy('requested_at', 'desc')
    .limit(100)
    .get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
