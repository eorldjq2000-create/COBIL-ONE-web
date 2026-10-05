import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildSpecRecord } from './qmsSpecRecord';

describe('qmsSpecRecord', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const baseBody = {
    item_key: 'ITEM-001',
    item_name: '정밀 볼트 M4',
    inspection_type: 'INCOMING',
    items: [
      {
        item_no: 1,
        name: '외경',
        type: 'NUMERIC',
        critical: true,
        lower: 3.9,
        upper: 4.1,
      },
      {
        item_no: 2,
        name: '외관 스크래치',
        type: 'PASS_FAIL',
        critical: false,
      },
    ],
  };

  it('buildSpecRecord - 기본 필드(version, uid, user_name) 매핑 검증', () => {
    // version 2, uid 'u_tester', user_name '김품질'이 specRecord에 정확히 주입됨
    const record = buildSpecRecord(baseBody, 2, 'u_tester', '김품질');
    expect(record.version).toBe(2);
    expect(record.created_by).toBe('u_tester');
    expect(record.created_by_name).toBe('김품질');
    expect(record.active).toBe(true);
  });

  it('buildSpecRecord - user_name이 undefined인 경우 기본값(검사원) 대체 검증', () => {
    // user_name 미제공(undefined) 시 기본 표시명 '검사원'으로 안전하게 fallback
    const record = buildSpecRecord(baseBody, 1, 'u_tester', undefined);
    expect(record.created_by_name).toBe('검사원');
  });

  it('buildSpecRecord - item_key 및 match_keys 중복 제거 및 공백 정규화', () => {
    // item_key ' ITEM-001 '과 match_keys ['ITEM-001', 'ITEM-ALT'] 중복 제거 후 2개로 정제
    const body = {
      ...baseBody,
      item_key: ' ITEM-001 ',
      match_keys: ['ITEM-001', 'ITEM-ALT', ''],
    };
    const record = buildSpecRecord(body, 1, 'uid_1', '테스터');
    expect(record.item_key).toBe('ITEM-001');
    expect(record.match_keys).toEqual(['ITEM-001', 'ITEM-ALT']);
  });

  it('buildSpecRecord - items 배열 내부 필드 정규화(수치형 및 합부형)', () => {
    // 수치형은 lower/upper 숫자 유지, 합부형은 null로 정규화되며 critical은 boolean으로 변환
    const record = buildSpecRecord(baseBody, 1, 'uid_1', '테스터');
    expect(record.items).toHaveLength(2);
    expect(record.items[0]).toEqual({
      item_no: 1,
      name: '외경',
      type: 'NUMERIC',
      critical: true,
      unit: null,
      method: null,
      lower: 3.9,
      upper: 4.1,
      target: null,
    });
    expect(record.items[1].lower).toBeNull();
    expect(record.items[1].upper).toBeNull();
  });

  it('buildSpecRecord - AQL 기본값 적용 (aql_level 누락 시 II, aql_value 누락 시 2.5)', () => {
    // body에 AQL 필드 생략 시 기본값 aql_level 'II', aql_value 2.5 자동 주입
    const record = buildSpecRecord(baseBody, 1, 'uid_1', '테스터');
    expect(record.aql_level).toBe('II');
    expect(record.aql_value).toBe(2.5);
  });

  it('buildSpecRecord - change_note 트리밍 및 빈 문자열 기본값 처리', () => {
    // change_note 앞뒤 공백 제거 및 누락 시 빈 문자열('') 할당
    const recordWithNote = buildSpecRecord({ ...baseBody, change_note: '  치수 공차 강화  ' }, 1, 'uid_1', '테스터');
    expect(recordWithNote.change_note).toBe('치수 공차 강화');

    const recordWithoutNote = buildSpecRecord(baseBody, 1, 'uid_1', '테스터');
    expect(recordWithoutNote.change_note).toBe('');
  });

  it('buildSpecRecord - body의 임의 미허용 필드(오염 데이터) 유출 차단 검증', () => {
    // 화이트리스트 외 임의 필드(unauthorized_field, is_admin)가 결과 specRecord에 복사되지 않음
    const dirtyBody = {
      ...baseBody,
      unauthorized_field: 'malicious_payload',
      is_admin: true,
    };
    const record = buildSpecRecord(dirtyBody, 1, 'uid_1', '테스터');
    expect('unauthorized_field' in record).toBe(false);
    expect('is_admin' in record).toBe(false);
  });

  it('buildSpecRecord - created_at 생성 시각 ISO 8601 형식 및 KST 익일 시점 검증', () => {
    // vi.setSystemTime(UTC 2026-10-05T15:30:00Z = KST 10-06 00:30) 기준 정확한 ISO 문자열 생성
    vi.useFakeTimers();
    const fixedTime = new Date('2026-10-05T15:30:00.000Z');
    vi.setSystemTime(fixedTime);

    const record = buildSpecRecord(baseBody, 1, 'uid_1', '테스터');
    expect(record.created_at).toBe('2026-10-05T15:30:00.000Z');
  });

  it('buildSpecRecord - supersedes 지정 및 superseded_by null 초기화 검증', () => {
    // 이전 규격 ID 'SPEC_PREV_001' 전달 시 supersedes에 보존되고 superseded_by는 null 유지
    const body = { ...baseBody, supersedes: 'SPEC_PREV_001' };
    const record = buildSpecRecord(body, 2, 'uid_1', '테스터');
    expect(record.supersedes).toBe('SPEC_PREV_001');
    expect(record.superseded_by).toBeNull();
  });
});
