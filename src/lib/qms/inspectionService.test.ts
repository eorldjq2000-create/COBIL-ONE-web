import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  getKstYearMonth,
  generateInspectionNumber,
  validateIdempotencyKey,
  hashString,
  FORBIDDEN_CORRECTION_FIELDS,
  ALLOWED_CORRECTION_FIELDS,
} from './inspectionService';

describe('inspectionService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('getKstYearMonth - UTC 15:00:00Z 경계값은 KST 익월 1일 00시로 계산', () => {
    // 2026-09-30 15:00:00Z + 9시간 = 2026-10-01 00:00:00 KST -> '202610'
    const input = new Date('2026-09-30T15:00:00Z');
    expect(getKstYearMonth(input)).toBe('202610');
  });

  it('getKstYearMonth - UTC 14:59:59Z 경계값은 KST 당월 30일 23:59:59로 계산', () => {
    // 2026-09-30 14:59:59Z + 9시간 = 2026-09-30 23:59:59 KST -> '202609'
    const input = new Date('2026-09-30T14:59:59Z');
    expect(getKstYearMonth(input)).toBe('202609');
  });

  it('getKstYearMonth - vi.setSystemTime(UTC 15:00) 기본 인자 연도 넘김 검증', () => {
    // 2026-12-31 15:00:00Z + 9시간 = 2027-01-01 00:00:00 KST -> '202701'
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T15:00:00Z'));
    expect(getKstYearMonth()).toBe('202701');
  });

  it('generateInspectionNumber - clean 8자 이상 시 접두어 제거 및 8자리 대문자 슬라이스', () => {
    // docId 'IB_order12345' -> clean 'ORDER123' (8자 슬라이스), ym '202610' -> 'INSP-202610-ORDER123'
    const docId = 'IB_order12345';
    const date = new Date('2026-10-01T00:00:00Z');
    const result = generateInspectionNumber(docId, date);
    expect(result).toBe('INSP-202610-ORDER123');
  });

  it('generateInspectionNumber - clean 8자 미만 시 sha256 해시 앞 8자리 대문자 적용', () => {
    // 'IB_12'는 정규화 시 2자(<8)이므로 hashString('IB_12').slice(0, 8).toUpperCase() 사용
    const docId = 'IB_12';
    const date = new Date('2026-10-01T00:00:00Z');
    const expectedHashSuffix = hashString(docId).slice(0, 8).toUpperCase();
    const result = generateInspectionNumber(docId, date);
    expect(result).toBe(`INSP-202610-${expectedHashSuffix}`);
  });

  it('generateInspectionNumber - 동일 입력에 대해 항상 동일한 출력(결정론적) 반환', () => {
    // 고정된 docId와 date 입력 시 결과 문자열 불변성 보장
    const docId = 'INSP_test_doc_001';
    const date = new Date('2026-10-05T09:00:00Z');
    const first = generateInspectionNumber(docId, date);
    const second = generateInspectionNumber(docId, date);
    expect(first).toBe(second);
  });

  it('validateIdempotencyKey - 허용 문자 및 최대 128자 경계값 검증', () => {
    // 영문, 숫자, dot, hyphen, underscore 허용 및 정확히 128자 길이 허용
    const validKey128 = 'A'.repeat(128);
    expect(validateIdempotencyKey('req_2026-10-05.v1')).toBe(true);
    expect(validateIdempotencyKey(validKey128)).toBe(true);
  });

  it('validateIdempotencyKey - 슬래시 포함, 공백, 빈 문자열, 128자 초과 시 거부', () => {
    // 129자(상한초과), 슬래시(/), 공백, 빈 문자열은 보안 및 키 정책상 거부
    const invalidKey129 = 'A'.repeat(129);
    expect(validateIdempotencyKey(invalidKey129)).toBe(false);
    expect(validateIdempotencyKey('key/with/slash')).toBe(false);
    expect(validateIdempotencyKey('   ')).toBe(false);
    expect(validateIdempotencyKey('')).toBe(false);
  });

  it('hashString - SHA-256 고정 64자리 및 빈 문자열 해시 검증', () => {
    // 빈 문자열 SHA-256 표준 해시값 e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 일치 검증
    const emptyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    expect(hashString('')).toBe(emptyHash);
    expect(hashString('test')).toBe(hashString('test'));
    expect(hashString('test1')).not.toBe(hashString('test2'));
  });

  it('FORBIDDEN_CORRECTION_FIELDS 와 ALLOWED_CORRECTION_FIELDS 상호 배타성 검증', () => {
    // 두 Set 간 교집합이 공집합(크기 0)이어야 필드 수정 권한 모순이 발생하지 않음
    for (const field of FORBIDDEN_CORRECTION_FIELDS) {
      expect(ALLOWED_CORRECTION_FIELDS.has(field)).toBe(false);
    }
  });

  it('getKstYearMonth 는 검사번호용 YYYYMM(구분자 없음) — UTC 09-30 15:00 = KST 10-01 00:00', () => {
    // 구분자 없는 형식은 의도된 것: generateInspectionNumber 가 INSP-YYYYMM-xxxx 로 쓴다(계약서의 'YYYY-MM' 가정이 틀렸음)
    expect(getKstYearMonth(new Date('2026-09-30T15:00:00Z'))).toBe('202610');
    expect(getKstYearMonth(new Date('2026-09-30T14:59:59Z'))).toBe('202609');
  });
});
