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
