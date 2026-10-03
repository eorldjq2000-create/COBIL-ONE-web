import type { DateLike } from '@/lib/kst';

export interface MobileApprovalDoc {
  id: string;
  title?: string;
  content?: string;
  doc_type?: string;
  status: string;
  requester_uid?: string;
  requester_name?: string;
  requester_rank?: string;
  requester_dept?: string;
  requester_stamp_url?: string;
  attached_file_url?: string;
  amount?: number | null;
  created_at?: DateLike;
  current_step_index?: number;
  approval_line?: unknown[];
  comments?: unknown[];
  attachments?: { name?: string; url?: string; size?: number }[];
  content_hash?: string;
  hashed_at?: string;
  collection?: string;
  _originalCollection?: string;
  pending_uids?: string[];
  [key: string]: unknown;
}

export interface ClassifiedDocs {
  pending: MobileApprovalDoc[];
  my: MobileApprovalDoc[];
  completed: MobileApprovalDoc[];
}

export type ApprovalTab = 'pending' | 'my' | 'completed';
