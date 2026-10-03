/**
 * 결재 시스템 핵심 정책 및 제약 상수 (REVIEW #16: 사장님 미결 4건 기본값 통합)
 * 1. 합의자 1명 반려 시: 즉시 문서 전체 반려 (IMMEDIATE_DOC_REJECT)
 * 2. 병렬 단계 설정 권한: 결재 모듈 구독사만 (APPROVAL_MODULE_ONLY)
 * 3. 대표 직권 처리: 단계 전체 즉시 통과 + 직권승인 기록 (COMPLETE_STEP)
 * 4. 모바일 푸시: v1 앱 내 알림함만 (APP_NOTICE_ONLY)
 */

export const APPROVAL_POLICY = {
  // 사장님 미결 4건
  REJECT_POLICY: 'IMMEDIATE_DOC_REJECT' as const,
  PARALLEL_CREATION_PERMISSION: 'APPROVAL_MODULE_ONLY' as const,
  EXECUTIVE_OVERRIDE_POLICY: 'COMPLETE_STEP' as const,
  PUSH_POLICY: 'APP_NOTICE_ONLY' as const,

  // 반려 사유 필수 여부 (REVIEW #19)
  REQUIRE_COMMENT_ON_REJECT: true,

  // 서명 및 문서 바이트 크기 상한 (REVIEW #7)
  MAX_SIGNATURE_DATA_URL_BYTES: 200 * 1024, // 200KB
  MAX_DOCUMENT_ESTIMATED_BYTES: 900 * 1024, // 900KB

  // 병렬 합의자 인원 수 제한 (REVIEW #6)
  PARALLEL_APPROVERS_MIN: 2,
  PARALLEL_APPROVERS_MAX: 5,
} as const;

export type RejectPolicyType = typeof APPROVAL_POLICY.REJECT_POLICY;
export type ParallelCreationPermissionType = typeof APPROVAL_POLICY.PARALLEL_CREATION_PERMISSION;
export type ExecutiveOverridePolicyType = typeof APPROVAL_POLICY.EXECUTIVE_OVERRIDE_POLICY;
export type PushPolicyType = typeof APPROVAL_POLICY.PUSH_POLICY;
