import { FieldValue } from 'firebase-admin/firestore';
import { RankWeight } from '@/constants/rankWeight';
import { computeApprovalContentHash } from './approvalContentHash';
import { isExpenseDoc, postApprovedExpenseJournal } from './expenseDoc';
import { buildApprovalNotice } from './approvalNotify';
import { verifyLeaveBalanceInTransaction } from './approvalLeaveBalance';
import { loadApproverInTx, updateCardClaim } from './approvalProcessingHelpers';

export interface SimpleApprovalCtx {
  t: FirebaseFirestore.Transaction;
  db: FirebaseFirestore.Firestore;
  company_code: string;
  collectionName: string;
  docId: string;
  docRef: FirebaseFirestore.DocumentReference;
  data: Record<string, any>;
  approverUid: string;
  action: 'APPROVED' | 'REJECTED';
  comment?: string;
  actualApproverStr?: string;
  docRequester: string;
  posted: any[];
  notices: any[];
}

/** 결재선이 없는 단순 결재 — 대표(master) 또는 이사 이상만 바로 승인·반려한다 */
export async function processSimpleApprovalInTx(ctx: SimpleApprovalCtx) {
  const { t, db, company_code, collectionName, docId, docRef, data, approverUid, action, comment, actualApproverStr, docRequester, posted, notices } = ctx;
  const approver = await loadApproverInTx(t, db, company_code, approverUid);
  const approverWeight = RankWeight[approver.rank] || 10;
  if (approver.role !== 'master' && approver.rank !== '대표' && approverWeight < (RankWeight['이사'] || 90)) {
    throw Object.assign(new Error('단순 결재는 대표(master) 또는 직급 가중치 이사 이상만 승인할 수 있습니다.'), { status: 403 });
  }
  if (action === 'APPROVED' && collectionName === 'LeaveRequests' && data.leave_bucket) {
    await verifyLeaveBalanceInTransaction(t, db, company_code, data, docRequester, docId);
  }
  const newComment = {
    author: actualApproverStr || approver.data.user_name || '결재자',
    text: comment || (action === 'APPROVED' ? '승인합니다.' : '반려합니다.'),
    action, time: new Date().toISOString()
  };
  const simpleHash = action === 'APPROVED'
    ? { content_hash: computeApprovalContentHash({ ...data, status: 'APPROVED' }), hashed_at: new Date().toISOString() }
    : {};
  t.update(docRef, {
    status: action, pending_uids: [], comments: FieldValue.arrayUnion(newComment),
    ...simpleHash, updated_at: FieldValue.serverTimestamp()
  });
  if (action === 'APPROVED') {
    if (isExpenseDoc(data)) await postApprovedExpenseJournal(db, t, company_code, data, approverUid, docId, posted);
    updateCardClaim(t, db, company_code, data, 'APPROVED');
    notices.push(buildApprovalNotice('COMPLETED', { docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid }));
  } else {
    updateCardClaim(t, db, company_code, data, 'REJECTED');
    notices.push(buildApprovalNotice('REJECTED', {
      docId, collectionName, title: data.title, recipients: [docRequester], actorUid: approverUid, reason: comment
    }));
  }
  return { success: true };
}
