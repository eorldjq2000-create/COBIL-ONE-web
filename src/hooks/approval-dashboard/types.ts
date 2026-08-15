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
  | "form_manage";     // 결재 양식 관리
