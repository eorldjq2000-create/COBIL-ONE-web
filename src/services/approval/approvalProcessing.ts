import { mergeParticipantUids } from './participantUids';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { notifyBudgetCrossing } from '@/services/budget/expenseBudgetGate';
import { resolveApproverAuth } from './approvalAuth';
import { computeApprovalContentHash } from './approvalContentHash';
import { ApprovalPolicyConfig, DEFAULT_APPROVAL_POLICY } from '@/types/approvalPolicy';
import { RankWeight, RankType } from '@/constants/rankWeight';
import { isExpenseDoc, assertExpectedStepIndex, postApprovedExpenseJournal } from './expenseDoc';
import { isParallelStep } from '@/lib/approval/lineHelpers';
import { applyParallelAction } from './approvalParallel';
import { calculatePendingUids } from './approvalCreationParallel';
import { buildApprovalNotice, sendApprovalNotices } from './approvalNotify';
import { processWorkflowDocInTransaction } from './approvalProcessingWorkflow';
import { APPROVAL_POLICY } from '@/lib/approval/approvalPolicy';
import { emitWebhook } from '@/lib/webhooks/emitWebhook';

export const ALLOWED_APPROVAL_COLLECTIONS = ['Approvals', 'LeaveRequests', 'Workflow_Docs'] as const;
export type AllowedApprovalCollection = typeof ALLOWED_APPROVAL_COLLECTIONS[number];

function isSignatureRequired(policy: ApprovalPolicyConfig, docType: string, amount: number): boolean {
  const effectiveMode = policy.form_policies?.[docType] || policy.signPolicyMode;
  if (effectiveMode === 'SIGNATURE_REQUIRED') return true;
  if (effectiveMode === 'AMOUNT_THRESHOLD') return amount >= policy.thresholdAmount;
  return false;
}

async function verifyLeaveBalanceInTransaction(
  t: FirebaseFirestore.Transaction,
  db: any,
  company_code: string,
  data: any,
  docRequester: string,
  currentDocId: string
) {
  const { computeLeaveGrants, addMonthsCivil, addDaysCivil } = await import('@/lib/hr/leaveEntitlement');
  const { countLeaveHours, resolveLeaveBucket } = await import('@/lib/hr/leaveTypes');
  const { toKstDateString } = await import('@/lib/kst');

  // Transactional reads - ALL t.get calls must precede any writes!
  const userRef = db.collection('Users').doc(docRequester);
  const hrRef = db.collection('Companies').doc(company_code).collection('Settings').doc('HR');
  const reqQuery = db.collection('Companies').doc(company_code).collection('LeaveRequests').where('uid', '==', docRequester);
  const adjQuery = db.collection('Companies').doc(company_code).collection('LeaveAdjustments').where('uid', '==', docRequester);

  const [userSnap, hrSnap, reqSnap, adjSnap] = (await Promise.all([
    t.get(userRef),
    t.get(hrRef),
    t.get(reqQuery),
    t.get(adjQuery),
  ])) as [any, any, any, any];

  const joinDate: string | null = userSnap.data()?.join_date || null;
  const policyMode = hrSnap.data()?.leave_policy?.mode || 'OFF';
  const asOf = data.start_date || toKstDateString();

  const grants = computeLeaveGrants({ joinDate, asOf, mode: policyMode });
  const monthlyGrants = grants.filter((g) => g.bucket === 'MONTHLY');
  const annualGrants = grants.filter((g) => g.bucket === 'ANNUAL');
  const allocMonthly = monthlyGrants.reduce((sum, g) => sum + g.days * 8, 0);
  const allocAnnual = annualGrants.reduce((sum, g) => sum + g.days * 8, 0);

  const monthlyStart = joinDate || null;
  const monthlyEnd = joinDate ? addDaysCivil(addMonthsCivil(joinDate, 12), -1) : null;

  let annualStart: string | null = null;
  let annualEnd: string | null = null;
  if (policyMode === 'OFF') {
    const yr = asOf.slice(0, 4);
    annualStart = `${yr}-01-01`;
    annualEnd = `${yr}-12-31`;
  } else if (annualGrants.length > 0) {
    annualStart = annualGrants[0].grantDate;
    annualEnd = annualGrants[0].expireDate;
  } else if (joinDate) {
    annualStart = addMonthsCivil(joinDate, 12);
    annualEnd = addDaysCivil(addMonthsCivil(joinDate, 24), -1);
  }

  let adjMonthly = 0;
  let adjAnnual = 0;
  adjSnap.forEach((doc: any) => {
    const adj = doc.data();
    const eff = adj.effective_date;
    if (adj.bucket === 'MONTHLY' && monthlyStart && monthlyEnd && eff >= monthlyStart && eff <= monthlyEnd) {
      adjMonthly += adj.hours || 0;
    } else if (adj.bucket === 'ANNUAL' && annualStart && annualEnd && eff >= annualStart && eff <= annualEnd) {
      adjAnnual += adj.hours || 0;
    }
  });

  let usedMonthly = 0;
  let usedAnnual = 0;
  reqSnap.forEach((doc: any) => {
    if (doc.id === currentDocId) return;
    const req = doc.data();
    if (req.status !== 'APPROVED') return;

    const bucket = req.leave_bucket || resolveLeaveBucket({
      type: req.type,
      joinDate,
      startDate: req.start_date,
      requestedHours: req.leave_hours,
    });
    if (!bucket) return;

    const hours = typeof req.leave_hours === 'number'
      ? req.leave_hours
      : countLeaveHours({ type: req.type, startDate: req.start_date, endDate: req.end_date });

    if (bucket === 'MONTHLY' && monthlyStart && monthlyEnd && req.start_date >= monthlyStart && req.start_date <= monthlyEnd) {
      usedMonthly += hours;
    } else if (bucket === 'ANNUAL' && annualStart && annualEnd && req.start_date >= annualStart && req.start_date <= annualEnd) {
      usedAnnual += hours;
    }
  });

  const monBal = allocMonthly + adjMonthly - usedMonthly;
  const annBal = allocAnnual + adjAnnual - usedAnnual;

  const targetBucket = data.leave_bucket;
  const currentBalance = targetBucket === 'MONTHLY' ? monBal : annBal;

  const reqHours = typeof data.leave_hours === 'number'
    ? data.leave_hours
    : countLeaveHours({
        type: data.type,
        startDate: data.start_date,
        endDate: data.end_date,
      });

  if (reqHours > currentBalance) {
    const err: any = new Error('잔여 부족으로 승인할 수 없습니다.');
    err.status = 409;
    throw err;
  }
}

export async function processApprovalRequest(
  company_code: string,
  collectionName: string,
  docId: string,
  approverUid: string,
  action: 'APPROVED' | 'REJECTED' | 'RESERVE',
  comment?: string,
  isProxy?: boolean,
  actualApproverStr?: string,
  signatureDataUrl?: string,
  expected_step_index?: number | null
) {
  if (!ALLOWED_APPROVAL_COLLECTIONS.includes(collectionName as AllowedApprovalCollection)) {
    const err: any = new Error('허용되지 않은 결재 대상 컬렉션입니다.');
    err.status = 400;
    throw err;
  }

  if (signatureDataUrl) {
    const byteLen = Buffer.byteLength(signatureDataUrl, 'utf8');
    if (byteLen > APPROVAL_POLICY.MAX_SIGNATURE_DATA_URL_BYTES) {
      const err: any = new Error('서명 데이터 크기가 제한(200KB)을 초과했습니다.');
      err.status = 400;
      err.code = 'SIGNATURE_TOO_LARGE';
      throw err;
    }
  }

  const db = getAdminDb();
  const targetCol = collectionName;
  const docRef = db.collection('Companies').doc(company_code).collection(targetCol).doc(docId);

  let posted: any[] = [];
  const notices: any[] = [];

  const result = await db.runTransaction(async (t) => {
    posted = [];
    notices.length = 0;
    const docSnap = await t.get(docRef);
    if (!docSnap.exists) throw new Error('결재 문서를 찾을 수 없습니다.');

    const data = docSnap.data()!;
    const line = Array.isArray(data.approval_line) ? [...data.approval_line] : [];
    const safeUpdate = (ref: any, updates: Record<string, any>) => {
      // BR-C3: 결재선이 바뀌면 참여자 목록을 누적(감소 없음) — 결재 문서(Approvals)만
      if (targetCol === 'Approvals' && Array.isArray(updates.approval_line)) {
        updates = { ...updates, participant_uids: mergeParticipantUids(data.participant_uids, { ...data, approval_line: updates.approval_line }) };
      }
      if (Buffer.byteLength(JSON.stringify({ ...data, ...updates }), 'utf8') > APPROVAL_POLICY.MAX_DOCUMENT_ESTIMATED_BYTES) {
        throw Object.assign(new Error('문서 전체 크기가 제한(900KB)을 초과했습니다.'), { status: 400, code: 'DOCUMENT_TOO_LARGE' });
      }
      t.update(ref, updates);
    };

    const currentIndex = typeof data.current_step_index === 'number'
      ? data.current_step_index
      : (typeof data.current_step_order === 'number' ? data.current_step_order - 1 : 0);

    // REVIEW #18 & 2차: 종결 단락은 문서 status가 APPROVED이고 그 ANY 단계가 APPROVED일 때만
    if (action !== 'RESERVE' && data.status !== 'PENDING' && data.status !== 'IN_PROGRESS') {
      if (data.status === 'APPROVED' && action === 'APPROVED') {
        const approvedAnyStep = line.find((s: any) =>
          isParallelStep(s) && s.mode === 'ANY' && s.status === 'APPROVED' && s.approvers.some((a: any) => a.uid === approverUid)
        );
        if (approvedAnyStep) {
          return { success: true, code: 'ALREADY_COMPLETED', message: '이미 다른 결재자에 의해 합의가 완료된 단계입니다.', stepDone: true };
        }
      }
      const err: any = new Error('이미 처리 완료된 결재 문서입니다.');
      err.status = 400;
      throw err;
    }

    const currentStep = line[currentIndex] || {};
    const isCurrentStepMember = isParallelStep(currentStep)
      ? currentStep.approvers?.some((a: any) => a.uid === approverUid)
      : ((currentStep.uid || currentStep.approverUid) === approverUid);

    if (!isCurrentStepMember) {
      const pastAnyStep = line.slice(0, currentIndex).find((s: any) =>
        isParallelStep(s) && s.mode === 'ANY' && s.status === 'APPROVED' && s.approvers.some((a: any) => a.uid === approverUid)
      );
      if (pastAnyStep && action === 'APPROVED') {
        return { success: true, code: 'ALREADY_COMPLETED', message: '이미 다른 결재자에 의해 합의가 완료된 단계입니다.', stepDone: true };
      }
    }

    assertExpectedStepIndex(currentIndex, expected_step_index);

    const docRequester = data.requester_uid || data.uid;
    if (docRequester && approverUid === docRequester) {
      const err: any = new Error('기안자 본인은 결재를 승인할 수 없습니다.');
      err.status = 403;
      throw err;
    }

    const policySnap = await t.get(db.collection('Companies').doc(company_code).collection('Settings').doc('approval_policy'));
    const policy: ApprovalPolicyConfig = policySnap.exists
      ? { ...DEFAULT_APPROVAL_POLICY, ...(policySnap.data() as ApprovalPolicyConfig) } : DEFAULT_APPROVAL_POLICY;

    if (action === 'REJECTED' && (APPROVAL_POLICY.REQUIRE_COMMENT_ON_REJECT || policy.requireCommentOnReject) && !comment?.trim()) {
      const err: any = new Error('반려 시 의견 작성이 필수입니다.');
      err.status = 400;
      throw err;
    }

    const docType = data.doc_type || data.type || '';
    const docAmount = Number(data.amount || data.total_amount || 0);

    if (action === 'APPROVED' && isSignatureRequired(policy, docType, docAmount) && !signatureDataUrl) {
      throw new Error('이 결재 문서는 회사 정책상 자필 서명이 필수입니다. 서명 후 다시 시도해주세요.');
    }

    if (targetCol === 'Workflow_Docs') {
      return processWorkflowDocInTransaction({
        t, company_code, docRef, data, approverUid, action,
        comment, actualApproverStr, signatureDataUrl, docRequester
      });
    }

    if (action === 'RESERVE') {
      const myStepIdx = line.findIndex((s: any, idx: number) => idx > currentIndex && (s.uid === approverUid || s.approverUid === approverUid));
      if (myStepIdx === -1) throw Object.assign(new Error('결재 예약 대상이 아닙니다.'), { status: 400 });
      if (isParallelStep(line[myStepIdx])) {
        throw Object.assign(new Error('합의 단계는 결재 예약을 지원하지 않습니다.'), { status: 400, code: 'PARALLEL_NOT_SUPPORTED' });
      }
      line[myStepIdx].is_auto_approved = true;
      safeUpdate(docRef, { approval_line: line, updated_at: FieldValue.serverTimestamp() });
      return { success: true };
    }

    if (line.length === 0) {
      const approverDocSnap = await t.get(db.collection('Users').doc(approverUid));
      const approverData = approverDocSnap.data() || {};
      if (approverData.company_code && approverData.company_code !== company_code) {
        throw Object.assign(new Error('타 회사의 사용자 문서입니다.'), { status: 403 });
      }
      if (approverData.is_approved !== true) {
        throw Object.assign(new Error('미승인 계정은 결재를 수행할 수 없습니다.'), { status: 403 });
      }
      const approverRank: RankType = (approverData.rank as RankType) || '사원';
      const approverRole = approverData.role || 'STAFF';
      const approverWeight = RankWeight[approverRank] || 10;
      if (approverRole !== 'master' && approverRank !== '대표' && approverWeight < (RankWeight['이사'] || 90)) {
        throw Object.assign(new Error('단순 결재는 대표(master) 또는 직급 가중치 이사 이상만 승인할 수 있습니다.'), { status: 403 });
      }
      if (action === 'APPROVED' && collectionName === 'LeaveRequests' && data.leave_bucket) {
        await verifyLeaveBalanceInTransaction(t, db, company_code, data, docRequester, docId);
      }
      const newComment = {
        author: actualApproverStr || approverData.user_name || '결재자',
        text: comment || (action === 'APPROVED' ? '승인합니다.' : '반려합니다.'),
        action, time: new Date().toISOString()
      };
      const isSimpleApproved = action === 'APPROVED';
      const simpleHash = isSimpleApproved
        ? { content_hash: computeApprovalContentHash({ ...data, status: 'APPROVED' }), hashed_at: new Date().toISOString() }
        : {};
      t.update(docRef, {
        status: action, pending_uids: [], comments: FieldValue.arrayUnion(newComment),
        ...simpleHash, updated_at: FieldValue.serverTimestamp()
      });
      if (action === 'APPROVED') {
        if (isExpenseDoc(data)) await postApprovedExpenseJournal(db, t, company_code, data, approverUid, docId, posted);
        if (data.card_transaction_id) {
          t.set(db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id),
            { claimStatus: 'APPROVED', updated_at: FieldValue.serverTimestamp() }, { merge: true });
        }
        notices.push(buildApprovalNotice('COMPLETED', { docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid }));
      } else {
        if (data.card_transaction_id) {
          t.set(db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id),
            { claimStatus: 'APPROVAL_NEEDED', claim_attempt: FieldValue.increment(1), updated_at: FieldValue.serverTimestamp() }, { merge: true });
        }
        notices.push(buildApprovalNotice('REJECTED', {
          docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid, reason: comment
        }));
      }
      return { success: true };
    }

    let stepDone = false;
    let parallelProgress: any = null;

    if (isParallelStep(currentStep)) {
      const approverDocSnap = await t.get(db.collection('Users').doc(approverUid));
      const approverData = approverDocSnap.data() || {};
      if (approverData.company_code && approverData.company_code !== company_code) {
        throw Object.assign(new Error('타 회사의 사용자 문서입니다.'), { status: 403 });
      }
      if (approverData.is_approved !== true) {
        throw Object.assign(new Error('미승인 계정은 결재를 수행할 수 없습니다.'), { status: 403 });
      }
      const approverRank: RankType = (approverData.rank as RankType) || '사원';
      const approverRole = approverData.role || 'STAFF';
      const isRepresentative = approverRole === 'master' || approverRank === '대표';

      const pRes = applyParallelAction({
        step: currentStep, approverUid, action, comment, signatureDataUrl,
        actualApproverStr, isRepresentative, representativeName: approverData.user_name || '대표'
      });
      line[currentIndex] = pRes.updatedStep;
      stepDone = pRes.stepDone;
      parallelProgress = pRes.progress;

      if (pRes.docRejected) {
        safeUpdate(docRef, {
          status: 'REJECTED', approval_line: line, pending_uids: [],
          comments: FieldValue.arrayUnion({
            author: actualApproverStr || approverData.user_name || '결재자',
            text: comment || '반려합니다.', action: 'REJECTED', time: new Date().toISOString(),
            stepIndex: currentIndex, progress: pRes.progress,
          }),
          updated_at: FieldValue.serverTimestamp()
        });
        if (data.card_transaction_id) {
          t.set(db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id),
            { claimStatus: 'APPROVAL_NEEDED', claim_attempt: FieldValue.increment(1), updated_at: FieldValue.serverTimestamp() }, { merge: true });
        }
        notices.push(buildApprovalNotice('REJECTED', {
          docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid, reason: comment
        }));
        return { success: true, status: 'REJECTED', stepDone: true, progress: pRes.progress };
      }

      if (!stepDone) {
        const nextPending = calculatePendingUids(line, currentIndex);
        safeUpdate(docRef, {
          approval_line: line, pending_uids: nextPending,
          comments: FieldValue.arrayUnion({
            author: actualApproverStr || approverData.user_name || '결재자',
            text: comment || `합의 (${pRes.progress.approved}/${pRes.progress.total})`,
            action: 'APPROVED', time: new Date().toISOString(),
            stepIndex: currentIndex, progress: pRes.progress,
          }),
          updated_at: FieldValue.serverTimestamp()
        });
        return { success: true, status: data.status, stepDone: false, progress: pRes.progress };
      }
    } else {
      const authResult = await resolveApproverAuth(t, company_code, approverUid, currentStep.uid, data.pending_since, data.branch, docRequester);
      if (!authResult.isMyTurn) {
        line[currentIndex].status = 'SKIPPED';
        line[currentIndex].skip_reason = authResult.skipReason;
        line[currentIndex].actual_approver_name = actualApproverStr || `${authResult.approverName} (${authResult.skipReason || '직권/대리 결재'})`;
      } else {
        line[currentIndex].status = action;
        line[currentIndex].actual_approver_name = actualApproverStr || authResult.approverName;
      }
      if (action === 'APPROVED' && signatureDataUrl) line[currentIndex].stamp_url = signatureDataUrl;

      if (action === 'REJECTED') {
        safeUpdate(docRef, {
          status: 'REJECTED', approval_line: line, pending_uids: [],
          comments: FieldValue.arrayUnion({ author: actualApproverStr, text: comment || '반려합니다.', action: 'REJECTED', time: new Date().toISOString() }),
          updated_at: FieldValue.serverTimestamp()
        });
        if (data.card_transaction_id) {
          t.set(db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id),
            { claimStatus: 'APPROVAL_NEEDED', claim_attempt: FieldValue.increment(1), updated_at: FieldValue.serverTimestamp() }, { merge: true });
        }
        notices.push(buildApprovalNotice('REJECTED', {
          docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid, reason: comment
        }));
        return { success: true, status: 'REJECTED' };
      }
      stepDone = true;
    }

    const nextIndex = currentIndex + 1;
    const isLastStep = nextIndex >= line.length;

    if (isLastStep) {
      if (action === 'APPROVED' && collectionName === 'LeaveRequests' && data.leave_bucket) {
        await verifyLeaveBalanceInTransaction(t, db, company_code, data, docRequester, docId);
      }
      const finalDoc = { ...data, approval_line: line, current_step_index: nextIndex, status: 'APPROVED' };
      safeUpdate(docRef, {
        status: 'APPROVED', current_step_index: nextIndex, approval_line: line, pending_uids: [],
        comments: FieldValue.arrayUnion({ author: actualApproverStr, text: comment || '승인합니다.', action: 'APPROVED', time: new Date().toISOString() }),
        content_hash: computeApprovalContentHash(finalDoc), hashed_at: new Date().toISOString(), updated_at: FieldValue.serverTimestamp()
      });
      if (isExpenseDoc(data)) await postApprovedExpenseJournal(db, t, company_code, data, approverUid, docId, posted);
      if (data.card_transaction_id) {
        t.set(db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id),
          { claimStatus: 'APPROVED', updated_at: FieldValue.serverTimestamp() }, { merge: true });
      }
      notices.push(buildApprovalNotice('COMPLETED', { docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid }));
      return { success: true, status: 'APPROVED', stepDone: true, ...(parallelProgress ? { progress: parallelProgress } : {}) };
    } else {
      const nextStep = line[nextIndex];
      const nextPendingUids = calculatePendingUids(line, nextIndex);
      safeUpdate(docRef, {
        current_step_index: nextIndex, approver_name: nextStep.name || nextStep.approver_name || '차순위 결재자',
        pending_since: new Date().toISOString(), approval_line: line, pending_uids: nextPendingUids,
        comments: FieldValue.arrayUnion({ author: actualApproverStr, text: comment || '승인 (다음 단계 진행)', action: 'APPROVED', time: new Date().toISOString() }),
        updated_at: FieldValue.serverTimestamp()
      });
      notices.push(buildApprovalNotice('STEP_ADVANCE', { docId, collectionName, title: data.title, recipients: nextPendingUids, actorUid: approverUid }));
      return { success: true, status: data.status, stepDone: true, ...(parallelProgress ? { progress: parallelProgress } : {}) };
    }
  });

  for (const p of posted) {
    await notifyBudgetCrossing({
      db, company_code, department_id: p.department_id, account_code: p.account_code, date: p.date, amount: p.amount,
    }).catch(err => console.warn('[approvalProcessing] notify error:', err));
  }

  if (notices.length > 0) {
    await sendApprovalNotices(db, company_code, notices).catch(err => console.warn('[approvalProcessing] notices error:', err));
  }

  const resStatus = (result as any)?.status;
  if (notices.some((n: any) => n.event === 'COMPLETED') || (targetCol === 'Workflow_Docs' && resStatus === 'COMPLETED')) {
    emitWebhook(company_code, 'approval.completed', `${targetCol}/${docId}`, {
      object: 'approval',
      id: docId,
      collection: targetCol,
      status: resStatus ?? 'APPROVED',
    });
  }

  return result;
}
