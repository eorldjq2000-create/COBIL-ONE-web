import { describe, it, expect } from 'vitest';
import { checkEvidence, validateTradeFields } from './validateTradeFields';

describe('trade/evidenceMatch.f1 — TT-F1 숫자 근거 값 비교 및 회귀 방지 시험', () => {
  const options = {
    today: '2026-10-10',
    trust: {
      packages_total: 0.99,
      bl_number: 0.99,
    },
  };

  it("'1' ↔ '1,200 CTNS' 불일치 (부분 일치 오탐 차단)", () => {
    // 1. checkEvidence 직접 검증
    const evRes = checkEvidence('1', '1,200 CTNS');
    expect(evRes.ok).toBe(false);
    expect(evRes.reason).toBe('VALUE_NOT_IN_EVIDENCE');

    // 2. validateTradeFields 통합 검증
    const res = validateTradeFields('PACKING', {
      packages_total: { value: '1', evidence_text: '1,200 CTNS' },
    }, options);
    expect(res.packages_total.status).toBe('UNCERTAIN');
    expect(res.packages_total.reason).toBe('VALUE_NOT_IN_EVIDENCE');
  });

  it("'1200' ↔ '1,200 CTNS' 일치 (쉼표 포함 숫자 토큰 값 일치)", () => {
    const evRes = checkEvidence('1200', '1,200 CTNS');
    expect(evRes.ok).toBe(true);

    const res = validateTradeFields('PACKING', {
      packages_total: { value: '1200', evidence_text: '1,200 CTNS' },
    }, options);
    expect(res.packages_total.status).toBe('OK');
  });

  it("'5' ↔ '0.5 CTNS' 불일치 (소수점 뒤 자리수 부분 일치 오탐 차단)", () => {
    const evRes = checkEvidence('5', '0.5 CTNS');
    expect(evRes.ok).toBe(false);
    expect(evRes.reason).toBe('VALUE_NOT_IN_EVIDENCE');

    const res = validateTradeFields('PACKING', {
      packages_total: { value: '5', evidence_text: '0.5 CTNS' },
    }, options);
    expect(res.packages_total.status).toBe('UNCERTAIN');
    expect(res.packages_total.reason).toBe('VALUE_NOT_IN_EVIDENCE');
  });

  it("'0.5' ↔ '0.5 CTNS' 일치 (소수점 숫자 토큰 값 일치)", () => {
    const evRes = checkEvidence('0.5', '0.5 CTNS');
    expect(evRes.ok).toBe(true);

    const res = validateTradeFields('PACKING', {
      packages_total: { value: '0.5', evidence_text: '0.5 CTNS' },
    }, options);
    expect(res.packages_total.status).toBe('OK');
  });

  it("'12' ↔ '1 2 CTNS' 불일치 (공백으로 분리된 숫자 토큰 결합 오탐 차단)", () => {
    const evRes = checkEvidence('12', '1 2 CTNS');
    expect(evRes.ok).toBe(false);
    expect(evRes.reason).toBe('VALUE_NOT_IN_EVIDENCE');

    const res = validateTradeFields('PACKING', {
      packages_total: { value: '12', evidence_text: '1 2 CTNS' },
    }, options);
    expect(res.packages_total.status).toBe('UNCERTAIN');
    expect(res.packages_total.reason).toBe('VALUE_NOT_IN_EVIDENCE');
  });

  it("'120' ↔ '120 CTNS' 일치 (일반 정수 토큰 일치)", () => {
    const evRes = checkEvidence('120', '120 CTNS');
    expect(evRes.ok).toBe(true);

    const res = validateTradeFields('PACKING', {
      packages_total: { value: '120', evidence_text: '120 CTNS' },
    }, options);
    expect(res.packages_total.status).toBe('OK');
  });

  it("문자 값 'ABC123' ↔ 'B/L No. ABC123' 일치 (비숫자 토큰 경계 검사 회귀 방지)", () => {
    const evRes = checkEvidence('ABC123', 'B/L No. ABC123');
    expect(evRes.ok).toBe(true);

    const res = validateTradeFields('BL', {
      bl_number: { value: 'ABC123', evidence_text: 'B/L No. ABC123' },
    }, options);
    expect(res.bl_number.status).toBe('OK');
  });
});
