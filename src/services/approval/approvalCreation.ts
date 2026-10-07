import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { isExpenseDoc } from './expenseDoc';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { isParallelStep } from '@/lib/approval/lineHelpers';
import {
  computeRequestHash,
  calculatePendingUids,
  validateAndNormalizeParallelLine,
  ApprovalCreationError,
} from './approvalCreationParallel';
import { buildApprovalNotice, sendApprovalNotices } from './approvalNotify';
import { buildGeneralApprovalDoc } from './approvalDocData';
import { computeParticipantUids } from './participantUids';
import { docBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';

export interface CreateApprovalOptions {
  cardTransactionId?: string;
  alreadySpent?: boolean;
}

export async function createApprovalRequest(
  company_code: string,
  payload: any,
  requesterUid: string,
  options?: CreateApprovalOptions
) {
  const db = getAdminDb();

  if (isExpenseDoc(payload)) {
    const rawAmount = payload.amount;
    const numAmount = typeof rawAmount === 'number' ? rawAmount : Number(rawAmount);
    const isInvalid = rawAmount === null || rawAmount === undefined || rawAmount === '' ||
      typeof rawAmount === 'boolean' || isNaN(numAmount) || !Number.isInteger(numAmount) || numAmount <= 0;
    if (isInvalid) throw new ApprovalCreationError('지출결의서는 1원 이상의 양의 정수 금액이어야 합니다.', 400);
  }

  const isEnterpriseAuto = isExpenseDoc(payload) ? false : Boolean(payload.is_enterprise_auto);
  const targetCollection = isEnterpriseAuto ? 'Workflow_Docs' : (payload.doc_type === '휴가신청서' ? 'LeaveRequests' : 'Approvals');

  const rawLine = Array.isArray(payload.approval_line) ? payload.approval_line : [];
  const hasParallel = rawLine.some((s: any) => isParallelStep(s) || Array.isArray(s?.approvers) || s?.mode !== undefined);

  if (hasParallel) {
    if (targetCollection !== 'Approvals') {
      throw new ApprovalCreationError('휴가 또는 자동전결 문서는 합의 단계를 지원하지 않습니다.', 400, 'PARALLEL_NOT_SUPPORTED');
    }
    const entitlement = await checkModuleEntitlement(company_code, 'approval');
    if (!entitlement?.allowed) {
      throw new ApprovalCreationError('전자결재 모듈 구독사만 합의 단계를 사용할 수 있습니다.', 403, 'MODULE_NOT_SUBSCRIBED');
    }
  }

  const idempotencyKey = payload.idempotency_key;
  let reqHash: string | null = null;

  if (idempotencyKey) {
    reqHash = computeRequestHash(payload);
    // 1. 기존 컬렉션 쿼리 (레거시 및 단위 테스트 호환)
    const existingSnap = await db.collection('Companies').doc(company_code)
      .collection(targetCollection).where('idempotency_key', '==', idempotencyKey).limit(1).get();
    if (existingSnap && !existingSnap.empty) {
      const existingDoc = existingSnap.docs[0];
      const rawData = typeof existingDoc.data === 'function' ? existingDoc.data() : existingDoc.data;
      const existingData = rawData as Record<string, unknown> | undefined;
      if (existingData?.request_hash && existingData.request_hash !== reqHash) {
        throw new ApprovalCreationError('동일한 Idempotency-Key로 다른 요청 본문이 이미 상신되었습니다.', 409, 'IDEMPOTENCY_CONFLICT');
      }
      return { id: existingDoc.id, isDuplicate: true };
    }
  }

  if (rawLine.length > 0) {
    payload.approval_line = await validateAndNormalizeParallelLine(rawLine, company_code, requesterUid, db);
  }

  let budgetResult: any = null;
  if (isExpenseDoc(payload)) {
    const { prepareExpenseBudget } = await import('@/services/budget/expenseBudgetGate');
    budgetResult = await prepareExpenseBudget(db, company_code, requesterUid, payload, options);
    payload.department_id = budgetResult.department_id;
    payload.date = budgetResult.date;
    if (budgetResult.appendApprover) {
      payload.approval_line = [...(payload.approval_line || []), budgetResult.appendApprover];
    }
  }

  if ((!payload.approval_line || payload.approval_line.length === 0) && !isEnterpriseAuto && payload.doc_type !== '휴가신청서') {
    const uCol = db.collection('Users').where('company_code', '==', company_code);
    const ceoSnap = await uCol.where('rank', '==', '대표').limit(1).get();
    const snap = ceoSnap.empty ? await uCol.where('role', '==', 'master').limit(1).get() : ceoSnap;
    const ceo = snap.docs[0];
    if (ceo && ceo.id !== requesterUid) {
      payload.approval_line = [{
        uid: ceo.id, approverUid: ceo.id, name: ceo.data().user_name || '대표',
        rank: ceo.data().rank || '대표', status: 'PENDING'
      }];
    }
  }

  let preparedLeaveData: any = null;
  if (payload.doc_type === '휴가신청서') {
    const { prepareLeaveRequest } = await import('@/services/leave/prepareLeaveRequest');
    const prepared = await prepareLeaveRequest({ company_code, requesterUid, payload, options: { firestore: db } });
    preparedLeaveData = prepared.data;
  }

  const nowIso = new Date().toISOString();
  const pendingUids = calculatePendingUids(payload.approval_line || [], 0);

  let data: any;
  if (preparedLeaveData) {
    data = {
      doc_type: '휴가신청서', title: payload.title || '휴가신청서',
      approval_line: Array.isArray(payload.approval_line) ? payload.approval_line : [],
      idempotency_key: idempotencyKey || null, request_hash: reqHash,
      requester_uid: requesterUid, uid: requesterUid,
      employee_name: preparedLeaveData.employee_name, type: preparedLeaveData.type,
      leave_bucket: preparedLeaveData.leave_bucket, leave_hours: preparedLeaveData.leave_hours,
      start_date: preparedLeaveData.start_date, end_date: preparedLeaveData.end_date,
      reason: preparedLeaveData.reason, status: 'PENDING',
      current_step_index: 0, pending_since: nowIso, pending_uids: pendingUids,
      holiday_check: preparedLeaveData.holiday_check, branch: payload.branch || null,
      is_enterprise_auto: Boolean(payload.is_enterprise_auto), created_at: FieldValue.serverTimestamp(),
    };
  } else {
    data = buildGeneralApprovalDoc({
      payload, company_code, requesterUid, idempotencyKey, reqHash, isEnterpriseAuto, budgetResult,
      cardTransactionId: options?.cardTransactionId, pendingUids, nowIso,
    });
  }

  // 지점 격리(BR-C3): 결재 문서에만 작성자 지점·참여자 목록을 서버가 기록(클라이언트 값 무시 — 맨 끝에 덮어씀)
  if (targetCollection === 'Approvals') {
    const actorBranch = await resolveActorBranchUid(db, company_code, requesterUid);
    data = { ...data, branch_uid: docBranchUid({ actor: actorBranch }), participant_uids: computeParticipantUids(data) };
  }

  let createdId = '';
  let isDuplicate = false;

  if (idempotencyKey) {
    const lockRef = db.collection('Companies').doc(company_code).collection('IdempotencyLocks').doc(`${requesterUid}_${idempotencyKey}`);
    const txRes = await db.runTransaction(async (transaction: any) => {
      const lockSnap = await transaction.get(lockRef);
      if (lockSnap.exists) {
        const lockData = typeof lockSnap.data === 'function' ? lockSnap.data() : lockSnap.data;
        if (lockData?.request_hash && lockData.request_hash !== reqHash) {
          throw new ApprovalCreationError('동일한 Idempotency-Key로 다른 요청 본문이 이미 상신되었습니다.', 409, 'IDEMPOTENCY_CONFLICT');
        }
        return { id: lockData.doc_id, isDuplicate: true };
      }
      const docRef = db.collection('Companies').doc(company_code).collection(targetCollection).doc();
      transaction.set(docRef, data);
      transaction.set(lockRef, {
        doc_id: docRef.id,
        request_hash: reqHash,
        created_at: FieldValue.serverTimestamp(),
      });
      return { id: docRef.id, isDuplicate: false };
    });
    createdId = txRes.id;
    isDuplicate = txRes.isDuplicate;
  } else {
    const docRef = await db.collection('Companies').doc(company_code).collection(targetCollection).add(data);
    createdId = docRef.id;
  }

  if (!isDuplicate && pendingUids.length > 0) {
    const notice = buildApprovalNotice('CREATE', {
      docId: createdId, collectionName: targetCollection,
      title: data.title || payload.title, recipients: pendingUids, actorUid: requesterUid,
    });
    sendApprovalNotices(db, company_code, [notice]).catch(() => {});
  }

  return { id: createdId, isDuplicate: isDuplicate || undefined, budget_check: budgetResult?.budget_check };
}
