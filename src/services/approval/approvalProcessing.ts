import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { FinanceService } from '../finance.service';
import { resolveApproverAuth } from './approvalAuth';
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

  return db.runTransaction(async (t) => {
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

      t.update(docRef, {
        current_step_order: nextOrder,
        approval_line: updatedLine,
        status: nextStatus,
        pending_since: nextStatus === 'COMPLETED' ? null : new Date().toISOString(),
        updated_at: FieldValue.serverTimestamp()
      });
      return { success: true, status: nextStatus };
    }

    // Approvals & LeaveRequests
    const line = Array.isArray(data.approval_line) ? [...data.approval_line] : [];
    const currentIndex = data.current_step_index || 0;

    if (action === 'RESERVE') {
      const myStepIdx = line.findIndex((s: any, idx: number) => idx > currentIndex && s.uid === approverUid);
      if (myStepIdx === -1) throw new Error('결재 예약 대상이 아닙니다.');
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

      const newComment = {
        author: actualApproverStr || approverData.user_name || '결재자',
        text: comment || (action === 'APPROVED' ? '승인합니다.' : '반려합니다.'),
        action,
        time: new Date().toISOString()
      };
      t.update(docRef, {
        status: action,
        comments: FieldValue.arrayUnion(newComment),
        updated_at: FieldValue.serverTimestamp()
      });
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
    } else {
      const nextIndex = currentIndex + 1;
      const isLastStep = nextIndex >= line.length;

      if (isLastStep) {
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
          updated_at: FieldValue.serverTimestamp()
        });

        // 지출결의서 최종 승인 시 회계 전표 자동 생성
        const docType = data.doc_type || data.type || '';
        const docTitle = data.title || '';
        if (docType === '지출결의서' || docType === 'EXPENSE' || docTitle.includes('지출결의')) {
          await FinanceService.createApprovedExpenseAndJournalInTransaction(db, t, company_code, {
            title: docTitle || '지출결의',
            category: data.category || '지출결의',
            amount: data.amount || 0,
            date: data.date,
            branch: data.branch,
            memo: data.reason || data.memo,
            created_by: data.requester_uid || approverUid,
            approval_doc_id: docId
          });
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
}
