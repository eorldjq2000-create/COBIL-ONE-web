export interface FileUploadState {
  keyPath: string;
  file_id?: string;
  upload_url?: string;
  upload_token?: string;
  expires_at?: string;
  uploaded?: boolean;
  verified?: boolean;
}

export interface PendingAction {
  id: string;
  type: "CREATE" | "UPDATE" | "SET";
  collectionName: string;
  company_code?: string;
  docId?: string;
  data: any;
  timestamp: number;
  app_schema_version?: number; // 🚀 [Phase 11.0] 큐 버전 각인
  offline_files?: { keyPath: string; base64: string }[]; // 🚀 [Phase 7] 오프라인 바이너리 보존
  retryCount?: number; // 🚀 [Phase 2] 오프라인 큐 DLQ(독약 메시지) 고도화용 카운터
  requiresManualReview?: boolean; // 🚀 7일 stale 자동 재시도 중단 및 수동검토 지정 플래그
  _flushedAt?: number;
  idempotency_key?: string; // 🚀 [PGR9-K7] 처음 생성된 키 저장해 재전송 시 그대로 사용
  conflict?: boolean; // 🚀 [PGR9-K7] 409 충돌 여부
  conflictError?: string; // 🚀 [PGR9-K7] 충돌 상세 메시지
  resource?: string; // 🚀 [PGR9-K7] v2 자원 이름
  row_version?: number; // 🚀 [PGR9-K7] v2 낙관적 락 버전 (UPDATE/PATCH 필수)

  // 🚀 [W4 X-S] 계정 및 회사/지점 UUID 스코프 격리
  authUserId?: string;
  companyId?: string;
  branchId?: string;

  // 🚀 [W4 X-S] 첨부 파일 단계별 상태 저장
  fileUploads?: Record<string, FileUploadState>;
}

// 🚀 [Phase 11.0 - 1. 스키마 업데이트 충돌 방어 (Migration Registry)]
export const APP_SCHEMA_VERSION = 2; // 현재 앱의 최신 스키마 버전

export const schemaMigrations: Record<number, (payload: any) => any> = {
  1: (v1Payload) => ({
    ...v1Payload,
    app_version: 2,
    migrated_from_v1: true,
  }),
};
