import { FieldValue } from 'firebase-admin/firestore';
import { resolveApproverAuth } from './approvalAuth';
import { computeApprovalContentHash } from './approvalContentHash';

export interface ProcessWorkflowDocParams {
  t: any;
  company_code: string;
  docRef: any;
  data: Record<string, any>;
  approverUid: string;
  action: 'APPROVED' | 'REJECTED' | 'RESERVE';
  comment?: string;
  actualApproverStr?: string;
  signatureDataUrl?: string;
  docRequester?: string;
}

export async function processWorkflowDocInTransaction(
  params: ProcessWorkflowDocParams
): Promise<{ success: boolean; status: string }> {
  const {
    t, company_code, docRef, data, approverUid, action,
    comment, actualApproverStr, signatureDataUrl, docRequester
  } = params;

  const currentOrder = data.current_step_order || 1;
  const line = Array.isArray(data.approval_line) ? data.approval_line : [];
  const currentStep = line.find((s: any) => s.stepOrder === currentOrder) || line[currentOrder - 1];

  const pendingTime = data.pending_since ||
    (typeof data.created_at?.toDate === 'function'
      ? data.created_at.toDate().toISOString()
      : typeof data.created_at === 'string'
      ? data.created_at
      : undefined);

  const authResult = await resolveApproverAuth(
    t,
    company_code,
    approverUid,
    currentStep?.approverUid,
    pendingTime,
    data.branch,
    docRequester
  );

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
