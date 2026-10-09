import { describe, expect, it } from 'vitest';
import { parseBatchInput } from './batchInput';

describe('parseBatchInput', () => {
  it('정상적인 취득 신고(ACQ) 입력을 파싱한다', () => {
    const res = parseBatchInput({
      kind: 'ACQ',
      agency: 'COMWEL',
      event_ids: ['evt_1', 'evt_2'],
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.kind).toBe('ACQ');
      expect(res.data.agency).toBe('COMWEL');
      expect(res.data.event_ids).toHaveLength(2);
    }
  });

  it('정상적인 보수총액 및 지급명세서 입력을 파싱한다', () => {
    const resWage = parseBatchInput({
      kind: 'WAGE_TOTAL',
      agency: 'COMWEL',
      period: '2026',
      uids: ['u_1', 'u_2'],
    });
    expect(resWage.success).toBe(true);

    const resWithholding = parseBatchInput({
      kind: 'WITHHOLDING_STATEMENT',
      agency: 'NTS',
      period: '2026',
      uids: ['u_1'],
      correction_of_batch_id: 'batch_orig_1',
    });
    expect(resWithholding.success).toBe(true);
  });

  it('정상적인 일용근로내용(DAILY_WORK) 입력을 파싱한다', () => {
    const res = parseBatchInput({
      kind: 'DAILY_WORK',
      agency: 'COMWEL',
      period: '2026-05',
      uids: ['u_1'],
    });
    expect(res.success).toBe(true);
  });

  it('허용되지 않는 kind-agency 조합이면 실패한다', () => {
    const res = parseBatchInput({
      kind: 'ACQ',
      agency: 'NTS',
      event_ids: ['evt_1'],
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('INVALID_AGENCY_KIND_COMBINATION');
    }
  });

  it('period 형식 오류를 감지한다 (월 00, 13, YYYY-MM 아님)', () => {
    const res1 = parseBatchInput({
      kind: 'DAILY_WORK',
      agency: 'COMWEL',
      period: '2026-00',
      uids: ['u_1'],
    });
    expect(res1.success).toBe(false);
    if (!res1.success) expect(res1.code).toBe('INVALID_PERIOD');

    const res2 = parseBatchInput({
      kind: 'DAILY_WORK',
      agency: 'COMWEL',
      period: '2026-13',
      uids: ['u_1'],
    });
    expect(res2.success).toBe(false);

    const res3 = parseBatchInput({
      kind: 'DAILY_WORK',
      agency: 'COMWEL',
      period: '2026',
      uids: ['u_1'],
    });
    expect(res3.success).toBe(false);

    const res4 = parseBatchInput({
      kind: 'ACQ',
      agency: 'COMWEL',
      period: '2026',
      event_ids: ['evt_1'],
    });
    expect(res4.success).toBe(false);
  });

  it('company_kind가 본문에 있으면 400 FORBIDDEN_INPUT으로 실패한다', () => {
    const res = parseBatchInput({
      kind: 'ACQ',
      agency: 'COMWEL',
      event_ids: ['evt_1'],
      company_kind: 'SELF',
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('FORBIDDEN_INPUT');
    }
  });

  it('대상 0건 또는 450건 초과 시 실패한다', () => {
    const res0 = parseBatchInput({
      kind: 'ACQ',
      agency: 'COMWEL',
      event_ids: [],
    });
    expect(res0.success).toBe(false);
    if (!res0.success) expect(res0.code).toBe('NO_TARGETS');

    const largeList = Array.from({ length: 451 }, (_, i) => `evt_${i}`);
    const res451 = parseBatchInput({
      kind: 'ACQ',
      agency: 'COMWEL',
      event_ids: largeList,
    });
    expect(res451.success).toBe(false);
    if (!res451.success) expect(res451.code).toBe('TOO_MANY_LINES');
  });

  it('중복 대상이 포함되어 있으면 실패한다', () => {
    const res = parseBatchInput({
      kind: 'WAGE_TOTAL',
      agency: 'COMWEL',
      period: '2026',
      uids: ['u_1', 'u_1'],
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('DUPLICATE_TARGET');
    }
  });

  it('정의되지 않은 키가 본문에 있으면 strict 검증에 의해 실패한다', () => {
    const res = parseBatchInput({
      kind: 'ACQ',
      agency: 'COMWEL',
      event_ids: ['evt_1'],
      unknown_field: 123,
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe('INVALID_INPUT');
    }
  });
});
