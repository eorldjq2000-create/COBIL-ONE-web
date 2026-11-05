import { validateBizNo } from './taxInvoice/validators';

/**
 * 사업자등록번호 필수 검증 및 정규화 공용 헬퍼 (AUDFIXA)
 * - 기존 taxInvoice/validators.ts 의 validateBizNo 검증 로직 재사용
 * - 하이픈·공백 제거 및 전각 변환 후 유효한 10자리 사업자등록번호만 반환
 * - 더미 번호(1234567890, 동일 숫자 10개), 9자리, 체크섬 오류 등은 null 반환
 * - 단일 문자열 및 회사 정보 객체({ biz_no, businessNumber, ... }) 모두 지원
 */
export function requireCorpNum(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }

  let candidate: unknown = raw;

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    candidate =
      obj.biz_no ??
      obj.businessNumber ??
      obj.business_number ??
      obj.corp_num ??
      obj.brn;
  }

  if (typeof candidate !== 'string' || candidate.trim() === '') {
    return null;
  }

  const res = validateBizNo(candidate);
  if (!res.ok) {
    return null;
  }

  return res.bizNo;
}
