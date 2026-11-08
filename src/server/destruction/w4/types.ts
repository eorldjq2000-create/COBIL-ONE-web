export type DestructionJobStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'EXECUTING'
  | 'COMPLETED'
  | 'BLOCKED'
  | 'FAILED';

export type DestructionItemStatus =
  | 'PENDING'
  | 'BLOCKED'
  | 'DESTROYED'
  | 'FAILED';

export interface DestructionJobRow {
  id: string;
  company_id: string;
  branch_id: string | null;
  job_no: string;
  cutoff_at: string;
  approved_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  status: DestructionJobStatus;
  created_by: string;
}

export interface DestructionItemRow {
  id: string;
  company_id: string;
  branch_id: string | null;
  destruction_job_id: string;
  resource_type: string;
  resource_id: string;
  data_class: string;
  retention_until: string | null;
  legal_hold_id: string | null;
  status: DestructionItemStatus;
}

export interface DestructionCertificateSummary {
  destroyed: number;
  blocked: number;
  failed: number;
  data_class?: string;
  cutoff_at?: string;
}

export interface DeletionAttemptResult {
  itemId: string;
  resourceId: string;
  bucket: string;
  objectKey: string;
  success: boolean;
  verifiedAbsent: boolean;
  error?: string;
}

export interface DestructionWorkerResult {
  destroyedCount: number;
  blockedCount: number;
  failedCount: number;
  results: DeletionAttemptResult[];
}
