import crypto from 'crypto';
import { APPROVAL_POLICY } from '@/lib/approval/approvalPolicy';
import { isParallelStep, stepUids } from '@/lib/approval/lineHelpers';
import type { ParallelApprover, ParallelStep } from '@/lib/approval/types';

export class ApprovalCreationError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number = 400, code?: string) {
    super(message);
    this.name = 'ApprovalCreationError';
    this.status = status;
    this.code = code;
  }
}

export function computeRequestHash(payload: Record<string, unknown>): string {
  const norm: Record<string, unknown> = {
    account_code: payload.account_code ?? null,
    amount: payload.amount !== undefined ? (payload.amount === null ? null : Number(payload.amount)) : null,
    approval_line: Array.isArray(payload.approval_line)
      ? payload.approval_line.map((s: any) => ({
          mode: s.mode || 'ALL',
          uids: stepUids(s).sort(),
        }))
      : [],
    attached_file_url: payload.attached_file_url ?? null,
    branch: payload.branch ?? null,
    category: payload.category ?? null,
    content: payload.content ? String(payload.content) : '',
    date: payload.date ?? null,
    department_id: payload.department_id ?? null,
    doc_title: payload.doc_title ?? null,
    doc_type: payload.doc_type ? String(payload.doc_type) : '',
    employee_name: payload.employee_name ?? null,
    end_date: payload.end_date ?? null,
    is_enterprise_auto: Boolean(payload.is_enterprise_auto),
    leave_bucket: payload.leave_bucket ?? null,
    leave_hours: payload.leave_hours !== undefined ? payload.leave_hours : null,
    leave_type: payload.leave_type ?? null,
    memo: payload.memo ?? null,
    reason: payload.reason ? String(payload.reason) : '',
    requester_name: payload.requester_name ?? null,
    start_date: payload.start_date ?? null,
    title: payload.title ? String(payload.title) : '',
    total_amount: payload.total_amount !== undefined ? (payload.total_amount === null ? null : Number(payload.total_amount)) : null,
    type: payload.type ?? null,
  };
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(norm).sort()) sorted[k] = norm[k];
  return crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}

export function calculatePendingUids(approvalLine: unknown[], currentStepIndex: number): string[] {
  if (!Array.isArray(approvalLine) || approvalLine.length === 0) return [];
  const step = approvalLine[currentStepIndex];
  if (!step) return [];

  if (isParallelStep(step)) {
    return step.approvers
      .filter((a) => a.status === 'PENDING')
      .map((a) => a.uid)
      .filter(Boolean);
  }

  const s = step as { uid?: string; approverUid?: string; status?: string };
  if (s.status && s.status !== 'PENDING') return [];
  const uid = s.uid || s.approverUid;
  return uid ? [uid] : [];
}

export async function validateAndNormalizeParallelLine(
  rawLine: any[],
  company_code: string,
  requesterUid: string,
  db: any
): Promise<any[]> {
  if (!Array.isArray(rawLine) || rawLine.length === 0) {
    return [];
  }

  const allUids = new Set<string>();
  const normalizedLine: any[] = [];

  for (const step of rawLine) {
    const isParallel = Boolean(step && (Array.isArray(step.approvers) || step.mode !== undefined || isParallelStep(step)));
    if (isParallel) {
      if (step.mode !== 'ALL' && step.mode !== 'ANY') {
        throw new ApprovalCreationError("합의 방식(mode)은 'ALL' 또는 'ANY' 여야 합니다.", 400, 'PARALLEL_STEP_INVALID');
      }
      const approvers = step.approvers;
      if (
        !Array.isArray(approvers) ||
        approvers.length < APPROVAL_POLICY.PARALLEL_APPROVERS_MIN ||
        approvers.length > APPROVAL_POLICY.PARALLEL_APPROVERS_MAX
      ) {
        throw new ApprovalCreationError('합의 단계는 2명 이상 5명 이하의 결재자가 필요합니다.', 400, 'PARALLEL_STEP_INVALID');
      }

      const mode = step.mode;
      const stepUidsSet = new Set<string>();
      const normalizedApprovers: ParallelApprover[] = [];

      for (const a of approvers) {
        const aObj = a as unknown as { uid?: string; approverUid?: string };
        const uid = aObj.uid || aObj.approverUid;
        if (!uid || typeof uid !== 'string') {
          throw new ApprovalCreationError('합의자 UID가 누락되었습니다.', 400, 'PARALLEL_STEP_INVALID');
        }
        if (uid === requesterUid) {
          throw new ApprovalCreationError('기안자 본인은 결재선에 포함될 수 없습니다.', 400, 'PARALLEL_STEP_INVALID');
        }
        if (stepUidsSet.has(uid) || allUids.has(uid)) {
          throw new ApprovalCreationError('결재선에 중복된 결재자가 포함되어 있습니다.', 400, 'PARALLEL_STEP_INVALID');
        }
        stepUidsSet.add(uid);
        allUids.add(uid);

        // REVIEW #6 & 2차: 합의자 검증 (존재, 동일 회사, is_approved===true, 탈퇴/정지 아님)
        const userDoc = await db.collection('Users').doc(uid).get();
        if (!userDoc.exists) {
          throw new ApprovalCreationError('합의자가 존재하지 않습니다.', 400, 'PARALLEL_STEP_INVALID');
        }
        const uData = userDoc.data();
        if (uData?.company_code !== company_code) {
          throw new ApprovalCreationError('동일 회사 소속이 아닌 합의자가 있습니다.', 400, 'PARALLEL_STEP_INVALID');
        }
        if (uData?.is_approved !== true) {
          throw new ApprovalCreationError('승인되지 않은 계정은 합의자로 지정할 수 없습니다.', 400, 'PARALLEL_STEP_INVALID');
        }
        const isWithdrawn = uData?.status === 'WITHDRAWN' || uData?.status === 'SUSPENDED' ||
          uData?.status === 'DELETED' || uData?.is_withdrawn === true || uData?.isActive === false;
        if (isWithdrawn) {
          throw new ApprovalCreationError('정지, 탈퇴 또는 비활성화된 사용자는 결재선에 지정할 수 없습니다.', 400, 'PARALLEL_STEP_INVALID');
        }

        normalizedApprovers.push({
          uid,
          name: uData?.user_name || a.name || '합의자',
          rank: uData?.rank || a.rank || '사원',
          status: 'PENDING',
        });
      }

      const firstApprover = normalizedApprovers[0];
      const parallelStep: ParallelStep = {
        uid: firstApprover.uid,
        approverUid: firstApprover.uid,
        name: `${firstApprover.name} 외 ${normalizedApprovers.length - 1}명`,
        rank: '합의',
        status: 'PENDING',
        mode,
        approvers: normalizedApprovers,
      };

      normalizedLine.push(parallelStep);
    } else {
      // 기존 순차 단계 검증
      const stepApproverUid = step.approverUid || step.uid;
      if (!stepApproverUid) {
        throw new ApprovalCreationError('결재선 결재자 ID(approverUid)가 누락되었습니다.', 400);
      }
      if (stepApproverUid === requesterUid) {
        throw new ApprovalCreationError('기안자 본인은 결재선에 포함될 수 없습니다.', 400);
      }
      if (allUids.has(stepApproverUid)) {
        throw new ApprovalCreationError('결재선에 중복된 결재자가 포함되어 있습니다.', 400);
      }
      allUids.add(stepApproverUid);

      const approverDoc = await db.collection('Users').doc(stepApproverUid).get();
      if (!approverDoc.exists || approverDoc.data()?.company_code !== company_code) {
        throw new ApprovalCreationError('결재자가 존재하지 않거나 동일 회사 소속이 아닙니다.', 400);
      }
      const seqUData = approverDoc.data();
      const isSeqWithdrawn = seqUData?.status === 'WITHDRAWN' || seqUData?.status === 'SUSPENDED' ||
        seqUData?.status === 'DELETED' || seqUData?.is_withdrawn === true || seqUData?.isActive === false;
      if (isSeqWithdrawn) {
        throw new ApprovalCreationError('정지, 탈퇴 또는 비활성화된 사용자는 결재선에 지정할 수 없습니다.', 400);
      }

      normalizedLine.push({
        ...step,
        uid: stepApproverUid,
        approverUid: stepApproverUid,
        status: 'PENDING',
      });
    }
  }

  return normalizedLine;
}
