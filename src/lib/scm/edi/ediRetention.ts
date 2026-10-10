// 임시 5년 — 설계 11절 Q1 확정 전
export const EDI_RAW_RETENTION_DAYS = 1825;
export const EDI_RAW_RETENTION_MAX_DAYS = 3650;

const RETENTION_REGEX = /^[1-9][0-9]{0,3}$/;

export function resolveRawRetentionDays(envValue: string | undefined): number {
  if (typeof envValue !== 'string') {
    return EDI_RAW_RETENTION_DAYS;
  }
  const trimmed = envValue.trim();
  if (!RETENTION_REGEX.test(trimmed)) {
    return EDI_RAW_RETENTION_DAYS;
  }
  const parsed = parseInt(trimmed, 10);
  if (parsed <= EDI_RAW_RETENTION_MAX_DAYS) {
    return parsed;
  }
  return EDI_RAW_RETENTION_DAYS;
}
