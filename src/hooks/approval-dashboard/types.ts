export type ApprovalCategory = 
  | "pending"          // 승인 대기
  | "to_check"         // 확인할 문서
  | "processed"        // 내가 처리한 문서
  | "my_drafts"        // 내가 기안
  | "my_progress"      // 진행 중
  | "my_completed"     // 완료
  | "my_rejected"      // 반려
  | "my_temp"          // 임시 저장
  | "all_docs"         // 전체 문서
  | "ref_docs"         // 참조 문서
  | "form_manage"      // 결재 양식 관리
  | "policy_settings"; // 결재 정책 설정

export interface ApprovalStepItem {
  step: number;
  role: string;
  name: string;
  uid?: string;
  status: string;
  approver_name?: string;
  approver_uid?: string;
  comment?: string;
  acted_at?: string;
  stamp_url?: string;
}

export interface ApprovalDocItem {
  id: string;
  _originalCollection?: string;
  doc_type?: string;
  title?: string;
  requester_uid?: string;
  requester_name?: string;
  drafter_uid?: string;
  drafter_name?: string;
  approver_name?: string;
  approver_uid?: string;
  approval_line?: ApprovalStepItem[];
  current_step_index?: number;
  pending_since?: string;
  branch?: string;
  amount?: number | null;
  content?: string;
  status?: string;
  created_at?: { seconds?: number; toDate?: () => Date; toMillis?: () => number };
  comments?: unknown[];
  leave_type?: string;
  start_date?: string;
  end_date?: string;
  reason?: string;
  [key: string]: unknown;
}
