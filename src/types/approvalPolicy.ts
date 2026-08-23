export type ApprovalSignPolicyMode = 
  | 'FLEXIBLE'            // 자율 선택 (도장 탭 / 서명 탭 결재자 선택)
  | 'STAMP_ONLY'           // 도장 원클릭 초고속 모드 (1초 승인)
  | 'SIGNATURE_REQUIRED'   // 자필 서명 필수 모드 (캔버스 서명 강제)
  | 'AMOUNT_THRESHOLD';    // 금액 기준 분기 모드 (기준금액 이상 자필서명)

export interface ApprovalPolicyConfig {
  signPolicyMode: ApprovalSignPolicyMode;
  thresholdAmount: number; // 기본값: 10,000,000 (1천만원)
  allowDrafterAutoStamp: boolean; // 기안 시 기안자 도장 자동 날인
  requireCommentOnReject: boolean; // 반려 시 사유 필수 입력
  form_policies?: Record<string, ApprovalSignPolicyMode>; // 양식별 개별 정책 오버라이드
  updated_at?: string;
  updated_by?: string;
}

export const DEFAULT_APPROVAL_POLICY: ApprovalPolicyConfig = {
  signPolicyMode: 'FLEXIBLE',
  thresholdAmount: 10000000,
  allowDrafterAutoStamp: true,
  requireCommentOnReject: true,
  form_policies: {},
};
