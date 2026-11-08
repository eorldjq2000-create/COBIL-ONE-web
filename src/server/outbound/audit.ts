/**
 * Outbound Audit Logger
 * 송신 기록에는 호스트·경로·메서드·바이트 수·가린 항목 수만 남고
 * 본문·헤더 값(Authorization 등)은 절대 남지 않습니다.
 */

export interface OutboundAuditLog {
  timestamp: string;
  host: string;
  path: string;
  method: string;
  byteLength: number;
  maskedCount: number;
  status?: number;
  durationMs?: number;
}

const auditLogBuffer: OutboundAuditLog[] = [];

/**
 * 외부 송신 감사 로그를 기록합니다. (본문, 헤더 값 없음)
 */
export function recordOutboundAudit(entry: Omit<OutboundAuditLog, 'timestamp'>): void {
  const record: OutboundAuditLog = {
    timestamp: new Date().toISOString(),
    ...entry,
  };

  auditLogBuffer.push(record);
  if (auditLogBuffer.length > 500) {
    auditLogBuffer.shift();
  }

  // 서버 로그 출력 (비밀값 및 본문 원천 배제)
  if (process.env.NODE_ENV !== 'test') {
    const summary =
      `[OUTBOUND_AUDIT] ${record.method} https://${record.host}${record.path} ` +
      `bytes=${record.byteLength} masked=${record.maskedCount} status=${record.status ?? '-'}`;
    console.info(summary);
  }
}

/**
 * 테스트 및 검증을 위한 로그 조회
 */
export function getAuditLogs(): readonly OutboundAuditLog[] {
  return [...auditLogBuffer];
}

/**
 * 테스트용 로그 초기화
 */
export function clearAuditLogs(): void {
  auditLogBuffer.length = 0;
}
