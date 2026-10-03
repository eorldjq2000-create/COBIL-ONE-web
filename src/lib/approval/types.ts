export type ParallelMode = 'ALL' | 'ANY';

export type ApproverStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SKIPPED';

export interface ParallelApprover {
  uid: string;
  name: string;
  rank?: string;
  status: ApproverStatus;
  actedAt?: string;
  comment?: string;
  stamp_url?: string;
  actual_approver_name?: string;
  skip_reason?: string;
}

export interface ParallelStep {
  uid: string;
  approverUid?: string;
  name: string;
  rank: string;
  status: string;
  mode: ParallelMode;
  approvers: ParallelApprover[];
  actedAt?: string;
  decision_kind?: string;
  decision_actor_uid?: string;
  decision_actor_name?: string;
  comment?: string;
  is_auto_approved?: boolean;
  stamp_url?: string;
  actual_approver_name?: string;
  skip_reason?: string;
}

export interface ApprovalStepProgress {
  approved: number;
  total: number;
  mode: ParallelMode;
  isComplete: boolean;
}

export interface ApprovalNoticePayload {
  event: 'CREATE' | 'STEP_ADVANCE' | 'COMPLETED' | 'REJECTED';
  docId: string;
  collectionName: string;
  title: string;
  recipients: string[];
  actorUid?: string;
  reason?: string;
}
