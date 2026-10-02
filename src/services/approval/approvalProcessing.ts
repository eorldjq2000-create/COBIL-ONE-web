import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { FinanceService } from '../finance.service';
import { notifyBudgetCrossing } from '@/services/budget/expenseBudgetGate';
import { resolveApproverAuth } from './approvalAuth';
import { computeApprovalContentHash } from './approvalContentHash';
import { ApprovalPolicyConfig, DEFAULT_APPROVAL_POLICY } from '@/types/approvalPolicy';
import { RankWeight, RankType } from '@/constants/rankWeight';

export const ALLOWED_APPROVAL_COLLECTIONS = ['Approvals', 'LeaveRequests', 'Workflow_Docs'] as const;
export type AllowedApprovalCollection = typeof ALLOWED_APPROVAL_COLLECTIONS[number];

function isSignatureRequired(policy: ApprovalPolicyConfig, docType: string, amount: number): boolean {
  const effectiveMode = policy.form_policies?.[docType] || policy.signPolicyMode;
  if (effectiveMode === 'SIGNATURE_REQUIRED') return true;
  if (effectiveMode === 'AMOUNT_THRESHOLD') return amount >= policy.thresholdAmount;
  return false; // FLEXIBLE, STAMP_ONLY는 서명 강제 없음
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
    if (doc.id === currentDocId) return; // 현재 승인 중인 문서는 제외
    const req = doc.data();
    if (req.status !== 'APPROVED') return; // 이미 승인 완료된 건만 사용량에 포함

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

/**
 * 결재 승인/반려/예약 처리 및 알림 생성 (단일 트랜잭션)
 */
export async function processApprovalRequest(
  company_code: string,
  collectionName: string,
  docId: string,
  approverUid: string,
  action: 'APPROVED' | 'REJECTED' | 'RESERVE',
  comment?: string,
  isProxy?: boolean,
  actualApproverStr?: string,
  signatureDataUrl?: string
) {
  if (!collectionName || !ALLOWED_APPROVAL_COLLECTIONS.includes(collectionName as any)) {
    const err: any = new Error(`허용되지 않은 결재 대상 컬렉션입니다: ${collectionName}`);
    err.status = 400;
    throw err;
  }
  const db = getAdminDb();
  const targetCol = collectionName;
  const docRef = db.collection('Companies').doc(company_code).collection(targetCol).doc(docId);

  let posted: any[] = [];
  const result = await db.runTransaction(async (t) => {
    posted = [];
    const docSnap = await t.get(docRef);
    if (!docSnap.exists) throw new Error('결재 문서를 찾을 수 없습니다.');

    const data = docSnap.data()!;
    if (action !== 'RESERVE' && data.status !== 'PENDING' && data.status !== 'IN_PROGRESS') {
      throw new Error('이미 처리 완료된 결재 문서입니다.');
    }

    // 기안자 본인은 어떤 경우에도 승인 불가 (403)
    const docRequester = data.requester_uid || data.uid;
    if (docRequester && approverUid === docRequester) {
      const err: any = new Error('기안자 본인은 결재를 승인할 수 없습니다.');
      err.status = 403;
      throw err;
    }

    const policyRef = db.collection('Companies').doc(company_code).collection('Settings').doc('approval_policy');
    const policySnap = await t.get(policyRef);
    const policy: ApprovalPolicyConfig = policySnap.exists
      ? { ...DEFAULT_APPROVAL_POLICY, ...(policySnap.data() as ApprovalPolicyConfig) }
      : DEFAULT_APPROVAL_POLICY;

    const docType = data.doc_type || data.type || '';
    const docAmount = Number(data.amount || data.total_amount || 0);

    if (action === 'APPROVED' && isSignatureRequired(policy, docType, docAmount) && !signatureDataUrl) {
      throw new Error('이 결재 문서는 회사 정책상 자필 서명이 필수입니다. 서명 후 다시 시도해주세요.');
    }

    if (targetCol === 'Workflow_Docs') {
      const currentOrder = data.current_step_order || 1;
      const line = data.approval_line || [];
      const currentStep = line.find((s: any) => s.stepOrder === currentOrder) || line[currentOrder - 1];

      // Workflow_Docs BOLA 재검증 (pending_since 우선 사용)
      const pendingTime = data.pending_since || (typeof data.created_at?.toDate === 'function' ? data.created_at.toDate().toISOString() : typeof data.created_at === 'string' ? data.created_at : undefined);
      const authResult = await resolveApproverAuth(t, company_code, approverUid, currentStep?.approverUid, pendingTime, data.branch, docRequester);

      const updatedLine = line.map((step: any) => {
        if (step.stepOrder === currentOrder) {
          const isProxyStep = !authResult.isMyTurn;
          const statusVal = action === 'REJECTED' ? 'REJECTED' : (isProxyStep ? 'SKIPPED' : 'APPROVED');
          const nameVal = actualApproverStr || (isProxyStep ? `${authResult.approverName} (${authResult.skipReason || '직권/대리 결재'})` : authResult.approverName);
          return {
            ...step,
            approverUid,
            approverName: nameVal,
            status: statusVal,
            skip_reason: isProxyStep ? authResult.skipReason : undefined,
            comment: comment || (action === 'APPROVED' ? (isProxyStep ? `${authResult.skipReason || '직권/대리'} 승인합니다.` : '승인합니다.') : '반려합니다.'),
            actedAt: new Date().toISOString(),
            ...(action === 'APPROVED' && signatureDataUrl ? { stamp_url: signatureDataUrl } : {})
          };
        }
        return step;
      });

      let nextOrder = currentOrder;
      let nextStatus = data.status;

      if (action === 'REJECTED') {
        nextStatus = 'REJECTED';
      } else {
        if (currentOrder >= (data.total_steps || updatedLine.length)) {
          nextStatus = 'COMPLETED';
        } else {
          nextOrder = currentOrder + 1;
        }
      }

      const isWorkflowCompleted = nextStatus === 'COMPLETED';
      const workflowHashFields = isWorkflowCompleted
        ? {
            content_hash: computeApprovalContentHash({ ...data, approval_line: updatedLine, status: 'COMPLETED' }),
            hashed_at: new Date().toISOString(),
          }
        : {};

      t.update(docRef, {
        current_step_order: nextOrder,
        approval_line: updatedLine,
        status: nextStatus,
        pending_since: nextStatus === 'COMPLETED' ? null : new Date().toISOString(),
        ...workflowHashFields,
        updated_at: FieldValue.serverTimestamp()
      });
      return { success: true, status: nextStatus };
    }

    // Approvals & LeaveRequests
    const line = Array.isArray(data.approval_line) ? [...data.approval_line] : [];
    const currentIndex = data.current_step_index || 0;

    if (action === 'RESERVE') {
      const myStepIdx = line.findIndex((s: any, idx: number) => idx > currentIndex && s.uid === approverUid);
      if (myStepIdx === -1) throw Object.assign(new Error('결재 예약 대상이 아닙니다.'), { status: 400 });
      line[myStepIdx].is_auto_approved = true;
      t.update(docRef, {
        approval_line: line,
        updated_at: FieldValue.serverTimestamp()
      });
      return { success: true };
    }

    // 단순 결재 (결재선 없는 문서: 기안자 403, 대표/이사 이상만 허용)
    if (line.length === 0) {
      const approverDocSnap = await t.get(db.collection('Users').doc(approverUid));
      const approverData = approverDocSnap.data() || {};

      if (approverData.company_code && approverData.company_code !== company_code) {
        const err: any = new Error('타 회사의 사용자 문서입니다.');
        err.status = 403;
        throw err;
      }

      if (approverData.is_approved !== true) {
        const err: any = new Error('미승인 계정은 결재를 수행할 수 없습니다.');
        err.status = 403;
        throw err;
      }

      const approverRank: RankType = (approverData.rank as RankType) || '사원';
      const approverRole = approverData.role || 'STAFF';
      const approverWeight = RankWeight[approverRank] || 10;
      const isDirectorOrMaster = approverRole === 'master' || approverRank === '대표' || approverWeight >= (RankWeight['이사'] || 90);

      if (!isDirectorOrMaster) {
        const err: any = new Error('단순 결재는 대표(master) 또는 직급 가중치 이사 이상만 승인할 수 있습니다.');
        err.status = 403;
        throw err;
      }

      if (action === 'APPROVED' && collectionName === 'LeaveRequests' && data.leave_bucket) {
        await verifyLeaveBalanceInTransaction(t, db, company_code, data, docRequester, docId);
      }

      const newComment = {
        author: actualApproverStr || approverData.user_name || '결재자',
        text: comment || (action === 'APPROVED' ? '승인합니다.' : '반려합니다.'),
        action,
        time: new Date().toISOString()
      };
      const isSimpleApproved = action === 'APPROVED';
      const simpleHashFields = isSimpleApproved
        ? {
            content_hash: computeApprovalContentHash({ ...data, status: 'APPROVED' }),
            hashed_at: new Date().toISOString(),
          }
        : {};

      t.update(docRef, {
        status: action,
        comments: FieldValue.arrayUnion(newComment),
        ...simpleHashFields,
        updated_at: FieldValue.serverTimestamp()
      });

      if (action === 'APPROVED') {
        // 지출결의서 승인 시 회계 전표 자동 생성
        const docType = data.doc_type || data.type || '';
        const docTitle = data.title || '';
        if (docType === '지출결의서' || docType === 'EXPENSE' || docTitle.includes('지출결의')) {
          const res = await FinanceService.createApprovedExpenseAndJournalInTransaction(db, t, company_code, {
            title: docTitle || '지출결의',
            category: data.category || '지출결의',
            amount: data.amount || 0,
            date: data.date,
            branch: data.branch,
            memo: data.reason || data.memo,
            created_by: data.requester_uid || approverUid,
            approval_doc_id: docId,
            account_code: data.account_code,
            department_id: data.department_id ?? null,
          });
          if (res?.posting) posted.push(res.posting);
        }

        if (data.card_transaction_id) {
          const cardTxRef = db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id);
          t.set(cardTxRef, {
            claimStatus: 'APPROVED',
            updated_at: FieldValue.serverTimestamp()
          }, { merge: true });
        }
      } else if (action === 'REJECTED') {
        if (data.card_transaction_id) {
          const cardTxRef = db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id);
          t.set(cardTxRef, {
            claimStatus: 'APPROVAL_NEEDED',
            claim_attempt: FieldValue.increment(1),
            updated_at: FieldValue.serverTimestamp()
          }, { merge: true });
        }
      }

      return { success: true };
    }

    // 다단계 결재 권한 검증 (BOLA & 타임아웃 서버 이중 검증)
    const currentStep = line[currentIndex] || {};
    const authResult = await resolveApproverAuth(t, company_code, approverUid, currentStep.uid, data.pending_since, data.branch, docRequester);

    if (!authResult.isMyTurn) {
      line[currentIndex].status = 'SKIPPED';
      line[currentIndex].skip_reason = authResult.skipReason;
      line[currentIndex].actual_approver_name = actualApproverStr || `${authResult.approverName} (${authResult.skipReason || '직권/대리 결재'})`;
    } else {
      line[currentIndex].status = action;
      line[currentIndex].actual_approver_name = actualApproverStr || authResult.approverName;
    }

    if (action === 'APPROVED' && signatureDataUrl) {
      line[currentIndex].stamp_url = signatureDataUrl;
    }

    if (action === 'REJECTED') {
      t.update(docRef, {
        status: 'REJECTED',
        approval_line: line,
        comments: FieldValue.arrayUnion({
          author: actualApproverStr,
          text: comment || '반려합니다.',
          action: 'REJECTED',
          time: new Date().toISOString()
        }),
        updated_at: FieldValue.serverTimestamp()
      });

      if (data.card_transaction_id) {
        const cardTxRef = db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id);
        t.set(cardTxRef, {
          claimStatus: 'APPROVAL_NEEDED',
          claim_attempt: FieldValue.increment(1),
          updated_at: FieldValue.serverTimestamp()
        }, { merge: true });
      }
    } else {
      const nextIndex = currentIndex + 1;
      const isLastStep = nextIndex >= line.length;

      if (isLastStep) {
        if (action === 'APPROVED' && collectionName === 'LeaveRequests' && data.leave_bucket) {
          await verifyLeaveBalanceInTransaction(t, db, company_code, data, docRequester, docId);
        }

        const finalDocForHash = { ...data, approval_line: line, current_step_index: nextIndex, status: 'APPROVED' };
        t.update(docRef, {
          status: 'APPROVED',
          current_step_index: nextIndex,
          approval_line: line,
          comments: FieldValue.arrayUnion({
            author: actualApproverStr,
            text: comment || '승인합니다.',
            action: 'APPROVED',
            time: new Date().toISOString()
          }),
          content_hash: computeApprovalContentHash(finalDocForHash),
          hashed_at: new Date().toISOString(),
          updated_at: FieldValue.serverTimestamp()
        });

        // 지출결의서 최종 승인 시 회계 전표 자동 생성
        const docType = data.doc_type || data.type || '';
        const docTitle = data.title || '';
        if (docType === '지출결의서' || docType === 'EXPENSE' || docTitle.includes('지출결의')) {
          const res = await FinanceService.createApprovedExpenseAndJournalInTransaction(db, t, company_code, {
            title: docTitle || '지출결의',
            category: data.category || '지출결의',
            amount: data.amount || 0,
            date: data.date,
            branch: data.branch,
            memo: data.reason || data.memo,
            created_by: data.requester_uid || approverUid,
            approval_doc_id: docId,
            account_code: data.account_code,
            department_id: data.department_id ?? null,
          });
          if (res?.posting) posted.push(res.posting);
        }

        if (data.card_transaction_id) {
          const cardTxRef = db.collection('Companies').doc(company_code).collection('CardTransactions').doc(data.card_transaction_id);
          t.set(cardTxRef, {
            claimStatus: 'APPROVED',
            updated_at: FieldValue.serverTimestamp()
          }, { merge: true });
        }
      } else {
        const nextStep = line[nextIndex];
        t.update(docRef, {
          current_step_index: nextIndex,
          approver_name: nextStep.name || nextStep.approver_name || '차순위 결재자',
          pending_since: new Date().toISOString(),
          approval_line: line,
          comments: FieldValue.arrayUnion({
            author: actualApproverStr,
            text: comment || '승인 (다음 단계 진행)',
            action: 'APPROVED',
            time: new Date().toISOString()
          }),
          updated_at: FieldValue.serverTimestamp()
        });
      }
    }

    return { success: true };
  });

  for (const p of posted) {
    await notifyBudgetCrossing({
      db,
      company_code,
      department_id: p.department_id,
      account_code: p.account_code,
      date: p.date,
      amount: p.amount,
    }).catch(err => console.warn('[approvalProcessing] notify error:', err));
  }

  return result;
}
