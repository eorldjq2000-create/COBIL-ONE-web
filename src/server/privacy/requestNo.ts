import { toKstDateString } from '@/lib/kst';

export interface PrivacyRequestNoParams {
  id: string;
  received_at?: string | Date | null;
}

/**
 * 개인정보 요청 접수번호 생성 도메인 유틸리티.
 * 형식: PR-{YYYYMMDD}-{id 마지막 8자리(대문자)}
 * - KST(UTC+9) 기준 날짜를 적용하여 자정 전후 접수 시 날짜 오차를 방지합니다.
 * - UUIDv7의 앞자리가 아닌 무작위 뒷자리를 채택하여 동시간대 접수 충돌을 차단합니다.
 */
export function privacyRequestNo({ id, received_at }: PrivacyRequestNoParams): string {
  const parsed = received_at instanceof Date
    ? received_at
    : (received_at ? new Date(received_at) : new Date());
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const kstDate = toKstDateString(date).replace(/-/g, '');
  const cleanId = String(id).replace(/-/g, '');
  const suffix = cleanId.slice(-8).toUpperCase();

  return `PR-${kstDate}-${suffix}`;
}
