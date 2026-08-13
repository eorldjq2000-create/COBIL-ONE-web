import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { RankWeight, RankType } from '@/constants/rankWeight';
import { FinanceService } from './finance.service';

export const approvalService = {
  /**
   * 결재(기안) 상신 로직 (서버 멱등성 검증 포함)
   */
  async createRequest(company_code: string, payload: any, requesterUid: string) {
    const db = getAdminDb();
    
    const targetCollection = payload.is_enterprise_auto
      ? 'Workflow_Docs'
      : payload.doc_type === '휴가신청서'
      ? 'LeaveRequests'
      : 'Approvals';

    const idempotencyKey = payload.idempotency_key;
    if (idempotencyKey) {
      const existingSnap = await db
        .collection('Companies')
        .doc(company_code)
        .collection(targetCollection)
        .where('idempotency_key', '==', idempotencyKey)
        .limit(1)
        .get();

      if (!existingSnap.empty) {
        const existingDoc = existingSnap.docs[0];
        return { id: existingDoc.id, isDuplicate: true };
      }
    }

    // 결재선이 비어있거나 없는 경우 1인 회사 / 단독 결재 지원 (대표 자동 채움)
    if ((!payload.approval_line || payload.approval_line.length === 0) && !payload.is_enterprise_auto && payload.doc_type !== '휴가신청서') {
      const ceoSnap = await db.collection('Users')
        .where('company_code', '==', company_code)
        .where('rank', '==', '대표')
        .limit(1).get();
      let ceo = ceoSnap.docs[0];
      if (!ceo) {
        const masterSnap = await db.collection('Users')
          .where('company_code', '==', company_code)
          .where('role', '==', 'master')
          .limit(1).get();
        ceo = masterSnap.docs[0];
      }
      if (ceo) {
        payload.approval_line = [{
          uid: ceo.id,
          name: ceo.data().user_name || '대표',
          rank: ceo.data().rank || (ceo.data().role === 'master' ? '대표' : '대표'),
          status: 'PENDING'
        }];
      }
    }

    const data = {
      ...payload,
      created_at: FieldValue.serverTimestamp(),
      status: payload.is_enterprise_auto ? 'IN_PROGRESS' : 'PENDING',
      requester_uid: requesterUid // BOLA 방어: 서버에서 주입
    };

    const docRef = await db.collection('Companies').doc(company_code).collection(targetCollection).add(data);
    return { id: docRef.id };
  },

  /**
   * 결재 승인/반려/예약 처리 및 알림 생성 (단일 트랜잭션)
   */
  async processRequest(company_code: string, collectionName: string, docId: string, approverUid: string, action: 'APPROVED' | 'REJECTED' | 'RESERVE', comment?: string, isProxy?: boolean, actualApproverStr?: string) {
    const db = getAdminDb();
    const targetCol = collectionName || 'Approvals';
    const docRef = db.collection('Companies').doc(company_code).collection(targetCol).doc(docId);

    // 공통 서버 권한 검증 헬퍼 (BOLA & 타임아웃 방어)
    const resolveApproverAuth = async (t: FirebaseFirestore.Transaction, stepUid: string | undefined, pendingSince?: string, docBranch?: string) => {
      const isMyTurn = !!stepUid && stepUid === approverUid;

      const approverDocSnap = await t.get(db.collection('Users').doc(approverUid));
      const approverData = approverDocSnap.data() || {};
      
      // 테넌트 격리 (Tenant Isolation) 방어
      if (approverData.company_code && approverData.company_code !== company_code) {
        throw new Error('타 회사의 사용자 문서입니다.');
      }

      if (approverData.is_approved !== true) {
        throw new Error('미승인 계정은 결재를 수행할 수 없습니다.');
      }

      const approverRank: RankType = (approverData.rank as RankType) || '사원';
      const approverBranch = approverData.branch || '';
      const approverRole = approverData.role || 'STAFF';

      const approverWeight = RankWeight[approverRank] || 10;
      const isBranchManager = (approverRank === '지점장' || approverWeight >= 50) && (docBranch ? approverBranch === docBranch : true);
      const isHQAdmin = approverWeight >= 50 || approverRole === 'master';

      let skipReason = '';
      if (!isMyTurn) {
        const hoursPending = pendingSince ? (Date.now() - new Date(pendingSince).getTime()) / 3600000 : 0;
        if (isBranchManager) {
          skipReason = '지점장 대리결재';
        } else if (isHQAdmin) {
          skipReason = 'HQ 관리자 직권승인';
        } else if (hoursPending >= 24) {
          skipReason = '24시간 경과 자동직권승인';
        } else {
          throw new Error('결재 권한이 없습니다 (24시간 타임아웃 미달).');
        }
      }

      return {
        isMyTurn,
        skipReason,
        approverName: approverData.user_name || '결재자'
      };
    };

    return db.runTransaction(async (t) => {
      const docSnap = await t.get(docRef);
      if (!docSnap.exists) throw new Error('결재 문서를 찾을 수 없습니다.');
      
      const data = docSnap.data()!;
      if (action !== 'RESERVE' && data.status !== 'PENDING' && data.status !== 'IN_PROGRESS') {
        throw new Error('이미 처리 완료된 결재 문서입니다.');
      }

      if (targetCol === 'Workflow_Docs') {
        const currentOrder = data.current_step_order || 1;
        const line = data.approval_line || [];
        const currentStep = line.find((s: any) => s.stepOrder === currentOrder) || line[currentOrder - 1];
        
        // Workflow_Docs BOLA 재검증 (pending_since 우선 사용)
        const pendingTime = data.pending_since || (typeof data.created_at?.toDate === 'function' ? data.created_at.toDate().toISOString() : typeof data.created_at === 'string' ? data.created_at : undefined);
        const authResult = await resolveApproverAuth(t, currentStep?.approverUid, pendingTime, data.branch);

        const updatedLine = line.map((step: any) => {
          if (step.stepOrder === currentOrder) {
            const isProxy = !authResult.isMyTurn;
            const statusVal = action === 'REJECTED' ? 'REJECTED' : (isProxy ? 'SKIPPED' : 'APPROVED');
            const nameVal = actualApproverStr || (isProxy ? `${authResult.approverName} (${authResult.skipReason || '직권/대리 결재'})` : authResult.approverName);
            return {
              ...step,
              approverUid,
              approverName: nameVal,
              status: statusVal,
              skip_reason: isProxy ? authResult.skipReason : undefined,
              comment: comment || (action === 'APPROVED' ? (isProxy ? `${authResult.skipReason || '직권/대리'} 승인합니다.` : '승인합니다.') : '반려합니다.'),
              actedAt: new Date().toISOString()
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

      // 단순 결재
      if (line.length === 0) {
        const newComment = {
          author: actualApproverStr || '결재자',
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
      const authResult = await resolveApproverAuth(t, currentStep.uid, data.pending_since, data.branch);

      if (!authResult.isMyTurn) {
        line[currentIndex].status = 'SKIPPED';
        line[currentIndex].skip_reason = authResult.skipReason;
        line[currentIndex].actual_approver_name = actualApproverStr || `${authResult.approverName} (${authResult.skipReason || '직권/대리 결재'})`;
      } else {
        line[currentIndex].status = action;
        line[currentIndex].actual_approver_name = actualApproverStr || authResult.approverName;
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
  },

  /**
   * 결재 승인 처리 및 알림 생성 (단일 트랜잭션) - 레가시 호환 유지
   */
  async approveRequest(company_code: string, approvalId: string, approverUid: string, comment?: string) {
    return this.processRequest(company_code, 'Approvals', approvalId, approverUid, 'APPROVED', comment);
  }
};
