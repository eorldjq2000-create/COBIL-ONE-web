import { describe, it, expect } from 'vitest';
import {
  calculateSubscriptionTax,
  getSubscriptionInvoiceDocId,
  getSubscriptionMgtKey,
} from './calculation';

describe('calculateSubscriptionTax', () => {
  it('정확한 10% 부가세 포함 금액 계산 (11,000원 -> 10,000원 + 1,000원)', () => {
    const res = calculateSubscriptionTax(11000);
    expect(res.supply).toBe(10000);
    expect(res.vat).toBe(1000);
    expect(res.total).toBe(11000);
    expect(res.supply + res.vat).toBe(res.total);
  });

  it('SPEC §2 반올림 규칙 (50,000원 -> supply 45,455원, vat 4,545원)', () => {
    const res = calculateSubscriptionTax(50000, 'round');
    expect(res.supply).toBe(45455);
    expect(res.vat).toBe(4545);
    expect(res.total).toBe(50000);
    expect(res.supply + res.vat).toBe(res.total);
  });

  it('TI-3 calculateLineAmount 호환 내림(floor) 규칙 (50,000원 -> 45,454원 + 4,546원)', () => {
    const res = calculateSubscriptionTax(50000, 'floor');
    expect(res.supply).toBe(45454);
    expect(res.vat).toBe(4546);
    expect(res.total).toBe(50000);
    expect(res.supply + res.vat).toBe(res.total);
  });

  it('환불 음수 금액 정상 처리 (-55,000원 -> -50,000원 + -5,000원)', () => {
    const res = calculateSubscriptionTax(-55000);
    expect(res.supply).toBe(-50000);
    expect(res.vat).toBe(-5000);
    expect(res.total).toBe(-55000);
    expect(res.supply + res.vat).toBe(res.total);
  });

  it('0원 결제 금액 처리', () => {
    const res = calculateSubscriptionTax(0);
    expect(res.supply).toBe(0);
    expect(res.vat).toBe(0);
    expect(res.total).toBe(0);
  });

  it('비정상 금액(NaN, Infinity) 에러 처리', () => {
    expect(() => calculateSubscriptionTax(NaN)).toThrow();
    expect(() => calculateSubscriptionTax(Infinity)).toThrow();
  });
});

describe('getSubscriptionInvoiceDocId (결정적 ID 및 100% 멱등성)', () => {
  it('정발행 문서는 결제 ID와 동일한 결정적 ID 생성', () => {
    const id = getSubscriptionInvoiceDocId('pay_1234567890');
    expect(id).toBe('pay_1234567890');
  });

  it('환불 수정발행 문서는 결제 ID에 _refund 접미사가 붙은 결정적 ID 생성', () => {
    const id = getSubscriptionInvoiceDocId('pay_1234567890', 'MODIFY');
    expect(id).toBe('pay_1234567890_refund');
  });

  it('빈 결제 ID 전달 시 예외 발생', () => {
    expect(() => getSubscriptionInvoiceDocId('')).toThrow();
    expect(() => getSubscriptionInvoiceDocId('   ')).toThrow();
  });
});

describe('getSubscriptionMgtKey', () => {
  it('팝빌 제약(24자 이하, 허용 특수문자만 포함) 만족', () => {
    const key = getSubscriptionMgtKey('pay_9876543210123456', 1);
    expect(key.length).toBeLessThanOrEqual(24);
    expect(key).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(key.startsWith('SUB-')).toBe(true);
  });

  it('수정발행 시 MOD- 접두사 사용', () => {
    const key = getSubscriptionMgtKey('pay_9876543210123456', 2, 'MODIFY');
    expect(key.length).toBeLessThanOrEqual(24);
    expect(key.startsWith('MOD-')).toBe(true);
  });
});
