import { describe, it, expect } from 'vitest';
import { judgeBySpec, QmsJudgeError } from './judgeBySpec';
import type { QmsSpec } from './qmsSpecTypes';

describe('judgeBySpec', () => {
  const baseSpec: QmsSpec = {
    item_key: 'ITEM-01',
    match_keys: ['ITEM-01'],
    item_name: '테스트 품목',
    inspection_type: 'INCOMING',
    version: 1,
    active: true,
    aql_level: 'II',
    aql_value: 2.5,
    items: [
      {
        item_no: 1,
        name: '길이',
        type: 'NUMERIC',
        lower: 9.5,
        upper: 10.5,
        critical: false,
      },
      {
        item_no: 2,
        name: '외관',
        type: 'PASS_FAIL',
        critical: false,
      },
    ],
    created_by: 'uid-test',
    created_by_name: '테스터',
    created_at: new Date().toISOString(),
  };

  it('LOT 120 Level II AQL 2.5: 시료 20개, 불량 1개는 PASS, 2개는 FAIL', () => {
    // 20 samples: 1 defective, 19 good
    const samples1 = Array.from({ length: 20 }, (_, idx) => {
      if (idx === 0) {
        return { '1': 10.51, '2': 'OK' }; // NG
      }
      return { '1': 10.0, '2': 'OK' };
    });

    const res1 = judgeBySpec(baseSpec, samples1, 120);
    expect(res1.recommended_sample_size).toBe(20);
    expect(res1.accept_number).toBe(1);
    expect(res1.reject_number).toBe(2);
    expect(res1.defect_count).toBe(1);
    expect(res1.judgment).toBe('PASS');
    expect(res1.status).toBe('COMPLETED');

    // 20 samples: 2 defective
    const samples2 = Array.from({ length: 20 }, (_, idx) => {
      if (idx === 0 || idx === 1) {
        return { '1': 10.51, '2': 'OK' }; // NG
      }
      return { '1': 10.0, '2': 'OK' };
    });

    const res2 = judgeBySpec(baseSpec, samples2, 120);
    expect(res2.defect_count).toBe(2);
    expect(res2.judgment).toBe('FAIL');
    expect(res2.status).toBe('NCR_TRIGGERED');
  });

  it('경계값 판정: 10.5 PASS, 10.5000001 NG, 9.5 PASS, 9.499 NG', () => {
    // Single lot item: recommended sample size = 1
    const s1 = [{ '1': 10.5, '2': 'OK' }];
    expect(judgeBySpec(baseSpec, s1, 1).judgment).toBe('PASS');

    const s2 = [{ '1': 10.5000001, '2': 'OK' }];
    expect(judgeBySpec(baseSpec, s2, 1).judgment).toBe('FAIL');

    const s3 = [{ '1': 9.5, '2': 'OK' }];
    expect(judgeBySpec(baseSpec, s3, 1).judgment).toBe('PASS');

    const s4 = [{ '1': 9.499, '2': 'OK' }];
    expect(judgeBySpec(baseSpec, s4, 1).judgment).toBe('FAIL');
  });

  it('음수 하한 및 소수점 값 처리', () => {
    const negSpec: QmsSpec = {
      ...baseSpec,
      items: [
        { item_no: 1, name: '온도오차', type: 'NUMERIC', lower: -0.5, upper: 0.5, critical: false },
      ],
    };
    expect(judgeBySpec(negSpec, [{ '1': -0.5 }], 1).judgment).toBe('PASS');
    expect(judgeBySpec(negSpec, [{ '1': -0.501 }], 1).judgment).toBe('FAIL');
    expect(judgeBySpec(negSpec, [{ '1': 1e-7 }], 1).judgment).toBe('PASS');
  });

  it('치명 항목(critical: true)은 1건만 NG여도 즉시 FAIL', () => {
    const critSpec: QmsSpec = {
      ...baseSpec,
      items: [
        { item_no: 1, name: '치명외관', type: 'PASS_FAIL', critical: true },
      ],
    };
    const res = judgeBySpec(critSpec, [{ '1': 'NG' }], 1);
    expect(res.judgment).toBe('FAIL');
    expect(res.status).toBe('NCR_TRIGGERED');
  });

  it('문자열 측정값, NaN, null, 누락 시 400 INVALID_MEASUREMENT 에러', () => {
    expect(() =>
      judgeBySpec(baseSpec, [{ '1': '10.0', '2': 'OK' } as any], 1)
    ).toThrowError(QmsJudgeError);

    expect(() =>
      judgeBySpec(baseSpec, [{ '1': null, '2': 'OK' } as any], 1)
    ).toThrowError(QmsJudgeError);

    expect(() =>
      judgeBySpec(baseSpec, [{ '1': NaN, '2': 'OK' } as any], 1)
    ).toThrowError(QmsJudgeError);

    expect(() =>
      judgeBySpec(baseSpec, [{ '1': 10.0 } as any], 1)
    ).toThrowError(QmsJudgeError);
  });

  it('모르는 item_no 키가 시료에 있으면 400 INVALID_MEASUREMENT', () => {
    expect(() =>
      judgeBySpec(baseSpec, [{ '1': 10.0, '2': 'OK', '99': 'extra' }], 1)
    ).toThrowError(QmsJudgeError);
  });

  it('시료 수 불일치 또는 잘못된 lot_size는 400 에러', () => {
    expect(() => judgeBySpec(baseSpec, [], 1)).toThrowError(QmsJudgeError);
    expect(() => judgeBySpec(baseSpec, [{ '1': 10, '2': 'OK' }], 0)).toThrowError(QmsJudgeError);
    expect(() => judgeBySpec(baseSpec, [{ '1': 10, '2': 'OK' }], -5)).toThrowError(QmsJudgeError);
    expect(() => judgeBySpec(baseSpec, [{ '1': 10, '2': 'OK' }], 1.5 as any)).toThrowError(QmsJudgeError);
  });
});
