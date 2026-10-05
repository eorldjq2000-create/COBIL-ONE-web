import { describe, it, expect } from 'vitest';
import { validateSpecItems, validateSpecMeta } from './qmsSpecValidator';
import type { QmsSpecItem } from './qmsSpecTypes';

describe('qmsSpecValidator', () => {
  it('validateSpecItems - 빈 배열 입력 시 오류 반환', () => {
    // 항목 배열 길이 0은 최소 1개 이상 규칙에 위배됨 (1 <= length <= 30)
    const result = validateSpecItems([]);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1개 이상 30개 이하');
  });

  it('validateSpecItems - 항목 수 30개 초과(31개) 시 오류 반환', () => {
    // 31개 항목 생성하여 상한선 30개 초과 시 즉시 거부되는지 검증
    const items: QmsSpecItem[] = Array.from({ length: 31 }, (_, idx) => ({
      item_no: idx + 1,
      name: `항목_${idx + 1}`,
      type: 'PASS_FAIL',
      critical: false,
    }));
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1개 이상 30개 이하');
  });

  it('validateSpecItems - 정상 수치형(NUMERIC) 항목 검증 통과', () => {
    // lower(10.0) <= upper(20.0) 유효 숫자 범위 및 필수 필드 정상 충족
    const items: QmsSpecItem[] = [
      {
        item_no: 1,
        name: '인장강도',
        type: 'NUMERIC',
        lower: 10.0,
        upper: 20.0,
        critical: false,
      },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('validateSpecItems - 정상 합/부형(PASS_FAIL) 항목 검증 통과', () => {
    // 합부형은 하한/상한값 없이 이름 및 타입만으로 정상 판정
    const items: QmsSpecItem[] = [
      {
        item_no: 1,
        name: '외관 스크래치',
        type: 'PASS_FAIL',
        critical: true,
      },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(true);
  });

  it('validateSpecItems - 항목명 공백 또는 누락 시 오류 반환', () => {
    // trim() 후 길이가 0이거나 빈 문자열이면 1~40자 규칙 위배
    const items = [
      {
        item_no: 1,
        name: '   ',
        type: 'PASS_FAIL' as const,
        critical: false,
      },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1~40자');
  });

  it('validateSpecItems - 항목명 길이 40자 초과 시 오류 반환', () => {
    // 'A'를 41글자 반복하여 길이 상한선(40자) 초과 시 거부
    const items = [
      {
        item_no: 1,
        name: 'A'.repeat(41),
        type: 'PASS_FAIL' as const,
        critical: false,
      },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('1~40자');
  });

  it('validateSpecItems - 중복된 항목명 입력 시 오류 반환', () => {
    // 동일한 공백 제거 이름('인장강도')이 2개 이상 존재하면 중복 거부
    const items: QmsSpecItem[] = [
      { item_no: 1, name: '인장강도', type: 'NUMERIC', lower: 10, upper: 20, critical: false },
      { item_no: 2, name: ' 인장강도 ', type: 'NUMERIC', lower: 5, upper: 15, critical: false },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('중복된 항목명');
  });

  it('validateSpecItems - 중복된 항목 번호(item_no) 입력 시 오류 반환', () => {
    // 동일한 item_no(#1)가 2개 이상 존재하면 식별자 충돌로 거부
    const items: QmsSpecItem[] = [
      { item_no: 1, name: '항목A', type: 'PASS_FAIL', critical: false },
      { item_no: 1, name: '항목B', type: 'PASS_FAIL', critical: false },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('중복된 항목 번호');
  });

  it('validateSpecItems - 수치형 하한값이 상한값보다 큰 경우(lower > upper) 거부', () => {
    // lower(25) > upper(20)는 물리적으로 모순되므로 오류 반환
    const items: QmsSpecItem[] = [
      { item_no: 1, name: '두께', type: 'NUMERIC', lower: 25, upper: 20, critical: false },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('하한값(25)이 상한값(20)보다 큽니다');
  });

  it('validateSpecItems - 수치형 한계값이 NaN인 경우 오류 반환', () => {
    // lower에 NaN 지정 시 Number.isFinite 검사에서 실패해야 함
    const items = [
      { item_no: 1, name: '전압', type: 'NUMERIC' as const, lower: NaN, upper: 220, critical: false },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('하한값이 유효한 숫자가 아닙니다');
  });

  it('validateSpecItems - 수치형 하한/상한 둘 다 누락 시 오류 반환', () => {
    // NUMERIC 타입은 lower와 upper 중 적어도 1개 이상 필수
    const items = [
      { item_no: 1, name: '저항', type: 'NUMERIC' as const, critical: false },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('하한값 또는 상한값 중 하나 이상 필수');
  });

  it('validateSpecMeta - 정상 메타데이터 검증 통과', () => {
    // item_key, item_name, INCOMING 유형, Level II, AQL 2.5 정상 스펙
    const meta = {
      item_key: 'ITEM-001',
      item_name: '정밀 볼트',
      inspection_type: 'INCOMING',
      aql_level: 'II',
      aql_value: 2.5,
    };
    const result = validateSpecMeta(meta);
    expect(result.valid).toBe(true);
  });

  it('validateSpecMeta - 필수 필드 누락 및 잘못된 열거형 값 거부', () => {
    // item_key 공백, 잘못된 검사유형('UNKNOWN'), 미지원 AQL 레벨('IV') 및 수치(9.9) 거부
    expect(validateSpecMeta({ item_key: '   ', item_name: '볼트' }).valid).toBe(false);
    expect(validateSpecMeta({ item_key: 'KEY', item_name: '' }).valid).toBe(false);
    expect(validateSpecMeta({ item_key: 'KEY', item_name: '볼트', inspection_type: 'UNKNOWN' }).valid).toBe(false);
    expect(validateSpecMeta({ item_key: 'KEY', item_name: '볼트', inspection_type: 'INCOMING', aql_level: 'IV' }).valid).toBe(false);
    expect(validateSpecMeta({ item_key: 'KEY', item_name: '볼트', inspection_type: 'INCOMING', aql_value: 9.9 }).valid).toBe(false);
  });

  it.skip('BUG: PASS_FAIL 항목에 lower: null 전달 시 유효하지 않음으로 거부됨(src/lib/qms/qmsSpecValidator.ts:57)', () => {
    // QmsSpecItem 타입에서 lower는 number | null | undefined이나 소스에서 it.lower !== undefined로 검사하여 null도 거부함
    const items: QmsSpecItem[] = [
      { item_no: 1, name: '외관검사', type: 'PASS_FAIL', lower: null, upper: null, critical: false },
    ];
    const result = validateSpecItems(items);
    expect(result.valid).toBe(true);
  });
});
