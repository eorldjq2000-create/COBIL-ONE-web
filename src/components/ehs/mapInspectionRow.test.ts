import { describe, expect, it } from 'vitest';
import { mapInspectionRow } from './mapInspectionRow';

describe('PGR133 안전점검 행 매핑', () => {
  it('jsonb result 안의 판정·제목·구역·점검표·유형을 읽는다', () => {
    const row = mapInspectionRow({
      id: 'i-1', inspection_no: 'INSP-1', inspected_on: '2026-11-20', status: 'OPEN',
      result: { result: 'FAIL', title: '소화기 점검', target_area: '창고', inspection_type: 'SPECIAL', checklist: [{ item: '압력', checked: false }], action_required_note: '교체' },
    }, 'COMP_A');
    expect(row.result).toBe('FAIL');
    expect(row.title).toBe('소화기 점검');
    expect(row.target_area).toBe('창고');
    expect(row.inspection_type).toBe('SPECIAL');
    expect(row.checklist).toHaveLength(1);
    expect(row.action_required_note).toBe('교체');
    expect(row.inspection_date).toBe('2026-11-20');
    expect(row.company_code).toBe('COMP_A');
  });

  it('문자열 result 는 그대로 쓴다', () => {
    expect(mapInspectionRow({ id: 'i-2', result: 'ACTION_NEEDED' }, 'COMP_A').result).toBe('ACTION_NEEDED');
  });

  it('result 가 없으면 예전처럼 PASS·기본 제목을 쓴다', () => {
    const row = mapInspectionRow({ id: 'i-3', inspection_no: 'INSP-3' }, 'COMP_A');
    expect(row.result).toBe('PASS');
    expect(row.title).toBe('INSP-3');
    expect(row.checklist).toEqual([]);
  });
});
