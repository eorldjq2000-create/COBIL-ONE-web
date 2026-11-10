import { describe, it, expect } from 'vitest';
import { judgeInspection } from './judge';
import { HttpError } from '@/server/http/errors';

describe('judgeInspection - QMS 품질 검사 판정 순수 함수', () => {
  const numericItem = {
    id: 'item-1',
    sequence_no: 1,
    characteristic: '외경',
    lower_limit: 10,
    upper_limit: 20,
  };

  const passFailItem = {
    id: 'item-2',
    sequence_no: 2,
    characteristic: '외관',
    lower_limit: null,
    upper_limit: null,
  };

  it('수치 항목 하한 10·상한 20에서 10·20 경계값 합격, 9.999·20.001 NG 판정', () => {
    const items = [numericItem];
    const plan = { sample_size: 4, accept_number: 1 };
    // 10: OK, 20: OK, 9.999: NG, 20.001: NG -> 총 불량 시료 2개 -> accept_number 1 초과로 FAILED
    const samples = [
      { '1': 10 },
      { '1': 20 },
      { '1': 9.999 },
      { '1': 20.001 },
    ];
    const result = judgeInspection(items, plan, samples);
    expect(result.status).toBe('FAILED');
    expect(result.defect_count).toBe(2);
    expect(result.item_summary[0].ng).toBe(2);
    expect(result.item_summary[0].min).toBe(9.999);
    expect(result.item_summary[0].max).toBe(20.001);
  });

  it('합부 항목 OK / NG 정상 처리', () => {
    const items = [passFailItem];
    const plan = { sample_size: 2, accept_number: 1 };
    const samples = [
      { '2': 'OK' },
      { '2': 'NG' },
    ];
    const result = judgeInspection(items, plan, samples);
    expect(result.status).toBe('PASSED');
    expect(result.defect_count).toBe(1);
    expect(result.item_summary[0].ng).toBe(1);
    expect(result.item_summary[0].min).toBeNull();
    expect(result.item_summary[0].max).toBeNull();
    expect(result.item_summary[0].mean).toBeNull();
  });

  it('합부 항목에 소문자 ok 또는 빈 문자열 전달 시 400 INVALID_MEASUREMENT 에러', () => {
    const items = [passFailItem];
    const plan = { sample_size: 1 };
    expect(() => judgeInspection(items, plan, [{ '2': 'ok' }])).toThrowError(HttpError);
    try {
      judgeInspection(items, plan, [{ '2': 'ok' }]);
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.code).toBe('INVALID_MEASUREMENT');
    }

    try {
      judgeInspection(items, plan, [{ '2': '' }]);
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.code).toBe('INVALID_MEASUREMENT');
    }
  });

  it('수치 항목에 NaN 또는 문자열 숫자 전달 시 400 INVALID_MEASUREMENT 에러', () => {
    const items = [numericItem];
    const plan = { sample_size: 1 };
    try {
      judgeInspection(items, plan, [{ '1': Number.NaN }]);
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.code).toBe('INVALID_MEASUREMENT');
    }

    try {
      judgeInspection(items, plan, [{ '1': '12' as any }]);
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.code).toBe('INVALID_MEASUREMENT');
    }
  });

  it('모르는 키 또는 빠진 키 전달 시 400 INVALID_MEASUREMENT 에러', () => {
    const items = [numericItem];
    const plan = { sample_size: 1 };
    // 모르는 키 '9'
    try {
      judgeInspection(items, plan, [{ '1': 15, '9': 'OK' } as any]);
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.code).toBe('INVALID_MEASUREMENT');
    }

    // 빠진 키
    try {
      judgeInspection([numericItem, passFailItem], { sample_size: 1 }, [{ '1': 15 }]);
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.code).toBe('INVALID_MEASUREMENT');
    }
  });

  it('accept_number 1에 불량 1개는 PASSED, 불량 2개는 FAILED', () => {
    const items = [numericItem];
    const plan = { sample_size: 3, accept_number: 1 };

    // 불량 1개
    const passResult = judgeInspection(items, plan, [
      { '1': 15 },
      { '1': 25 }, // NG
      { '1': 15 },
    ]);
    expect(passResult.status).toBe('PASSED');
    expect(passResult.defect_count).toBe(1);

    // 불량 2개
    const failResult = judgeInspection(items, plan, [
      { '1': 15 },
      { '1': 25 }, // NG
      { '1': 5 },  // NG
    ]);
    expect(failResult.status).toBe('FAILED');
    expect(failResult.defect_count).toBe(2);
  });

  it('시료 개수 불일치 시 400 SAMPLE_SIZE_MISMATCH 에러', () => {
    const items = [numericItem];
    const plan = { sample_size: 5 };
    try {
      judgeInspection(items, plan, [{ '1': 15 }, { '1': 15 }]);
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.code).toBe('SAMPLE_SIZE_MISMATCH');
    }
  });

  it('기준서 항목 0개 시 409 SPEC_HAS_NO_ITEMS 에러', () => {
    try {
      judgeInspection([], { sample_size: 1 }, [{ '1': 15 }]);
    } catch (e: any) {
      expect(e.status).toBe(409);
      expect(e.code).toBe('SPEC_HAS_NO_ITEMS');
    }
  });

  it('sample_size가 양의 정수가 아니면 409 SPEC_SAMPLING_PLAN_INVALID 에러', () => {
    try {
      judgeInspection([numericItem], { sample_size: 0 }, []);
    } catch (e: any) {
      expect(e.status).toBe(409);
      expect(e.code).toBe('SPEC_SAMPLING_PLAN_INVALID');
    }

    try {
      judgeInspection([numericItem], { sample_size: -1 }, []);
    } catch (e: any) {
      expect(e.status).toBe(409);
      expect(e.code).toBe('SPEC_SAMPLING_PLAN_INVALID');
    }

    try {
      judgeInspection([numericItem], { sample_size: 2.5 }, []);
    } catch (e: any) {
      expect(e.status).toBe(409);
      expect(e.code).toBe('SPEC_SAMPLING_PLAN_INVALID');
    }
  });
});
