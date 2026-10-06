import { describe, it, expect } from 'vitest';
import { toKstDateString } from '@/lib/kst';
import { computeAmendedTaxInvoice, normalizeAmendedReason } from './amendedTaxInvoice';

describe('amendedTaxInvoice — 수정세금계산서 작성일·금액 계산기 (부가가치세법 시행령 제70조)', () => {
  const today = '2026-10-06';
  const originalDate = '2026-09-15';

  it('normalizeAmendedReason: 사유 3종 정규화 및 알 수 없는 사유 처리', () => {
    expect(normalizeAmendedReason('RETURN')).toBe('RETURN');
    expect(normalizeAmendedReason('환입')).toBe('RETURN');
    expect(normalizeAmendedReason('CONTRACT_CANCEL')).toBe('CONTRACT_CANCEL');
    expect(normalizeAmendedReason('계약해제')).toBe('CONTRACT_CANCEL');
    expect(normalizeAmendedReason('PRICE_CHANGE')).toBe('PRICE_CHANGE');
    expect(normalizeAmendedReason('공급가액 증감')).toBe('PRICE_CHANGE');
    expect(normalizeAmendedReason('UNKNOWN')).toBeNull();
  });

  describe('사유 3종 × 과세유형 전환 여부 분기', () => {
    it('1호 환입 (일반): 작성일=환입일, 비고=당초작성일, 금액=음(-)', () => {
      const res = computeAmendedTaxInvoice({
        reason: 'RETURN', originalWriteDate: originalDate, eventDate: '2026-10-01',
        supplyDelta: 100000, taxTypeChanged: false, todayKst: today,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.writeDate).toBe('2026-10-01');
        expect(res.remark).toBe(originalDate);
        expect(res.supplyAmount).toBe(-100000);
        expect(res.taxAmount).toBe(-10000);
        expect(res.totalAmount).toBe(-110000);
      }
    });

    it('1호 환입 (과세유형 전환): 작성일=당초작성일, 비고=환입일, 금액=음(-)', () => {
      const res = computeAmendedTaxInvoice({
        reason: '환입', originalWriteDate: originalDate, eventDate: '2026-10-01',
        supplyDelta: -100000, taxTypeChanged: true, todayKst: today,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.writeDate).toBe(originalDate);
        expect(res.remark).toBe('2026-10-01');
        expect(res.supplyAmount).toBe(-100000);
        expect(res.taxAmount).toBe(-10000);
      }
    });

    it('2호 계약해제 (일반): 작성일=계약해제일, 비고=당초작성일, 금액=음(-), 전액', () => {
      const res = computeAmendedTaxInvoice({
        reason: 'CONTRACT_CANCEL', originalWriteDate: originalDate, eventDate: '2026-10-02',
        supplyDelta: 500000, taxTypeChanged: false, todayKst: today,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.writeDate).toBe('2026-10-02');
        expect(res.remark).toBe(originalDate);
        expect(res.supplyAmount).toBe(-500000);
        expect(res.taxAmount).toBe(-50000);
        expect(res.totalAmount).toBe(-550000);
      }
    });

    it('2호 계약해제 (과세유형 전환): 작성일=당초작성일, 비고=해제일, 금액=음(-)', () => {
      const res = computeAmendedTaxInvoice({
        reason: '계약해제', originalWriteDate: originalDate, eventDate: '2026-10-02',
        supplyDelta: 500000, taxTypeChanged: true, todayKst: today,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.writeDate).toBe(originalDate);
        expect(res.remark).toBe('2026-10-02');
        expect(res.supplyAmount).toBe(-500000);
      }
    });

    it('3호 공급가액 증감 (추가 증액, 일반): 작성일=사유발생일, 비고 없음, 금액=양(+)', () => {
      const res = computeAmendedTaxInvoice({
        reason: 'PRICE_CHANGE', originalWriteDate: originalDate, eventDate: '2026-10-03',
        supplyDelta: 20000, taxTypeChanged: false, todayKst: today,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.writeDate).toBe('2026-10-03');
        expect(res.remark).toBe('');
        expect(res.supplyAmount).toBe(20000);
        expect(res.taxAmount).toBe(2000);
      }
    });

    it('3호 공급가액 증감 (차감 감액, 일반): 작성일=사유발생일, 비고 없음, 금액=음(-)', () => {
      const res = computeAmendedTaxInvoice({
        reason: '공급가액 증감', originalWriteDate: originalDate, eventDate: '2026-10-03',
        supplyDelta: -30000, taxTypeChanged: false, todayKst: today,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.writeDate).toBe('2026-10-03');
        expect(res.remark).toBe('');
        expect(res.supplyAmount).toBe(-30000);
        expect(res.taxAmount).toBe(-3000);
      }
    });

    it('3호 공급가액 증감 (과세유형 전환): 작성일=당초작성일, 비고=사유발생일', () => {
      const res = computeAmendedTaxInvoice({
        reason: 'PRICE_CHANGE', originalWriteDate: originalDate, eventDate: '2026-10-03',
        supplyDelta: 40000, taxTypeChanged: true, todayKst: today,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.writeDate).toBe(originalDate);
        expect(res.remark).toBe('2026-10-03');
        expect(res.supplyAmount).toBe(40000);
      }
    });
  });

  describe('음수 및 세액 부호·절사 검증 (공용 orderAmounts.vatOf)', () => {
    it('세액 절사: 공급가 9,999원 증액 시 세액 999원 / 감액 시 -999원', () => {
      const p = computeAmendedTaxInvoice({
        reason: 'PRICE_CHANGE', originalWriteDate: originalDate, eventDate: '2026-10-04',
        supplyDelta: 9999, todayKst: today,
      });
      expect(p.ok).toBe(true);
      if (p.ok) {
        expect(p.supplyAmount).toBe(9999);
        expect(p.taxAmount).toBe(999);
        expect(p.totalAmount).toBe(10998);
      }

      const m = computeAmendedTaxInvoice({
        reason: 'PRICE_CHANGE', originalWriteDate: originalDate, eventDate: '2026-10-04',
        supplyDelta: -9999, todayKst: today,
      });
      expect(m.ok).toBe(true);
      if (m.ok) {
        expect(m.supplyAmount).toBe(-9999);
        expect(m.taxAmount).toBe(-999);
      }
    });
  });

  describe('오류 검증 (사유일 < 최초작성일, 미래 날짜, 0원, 잘못된 입력)', () => {
    it('사유일 < 당초 작성일 오류', () => {
      const res = computeAmendedTaxInvoice({
        reason: 'RETURN', originalWriteDate: '2026-09-15', eventDate: '2026-09-10',
        supplyDelta: 10000, todayKst: today,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('EVENT_DATE_BEFORE_ORIGINAL');
    });

    it('미래 날짜 오류 (사유일 > 오늘)', () => {
      const res = computeAmendedTaxInvoice({
        reason: 'RETURN', originalWriteDate: '2026-09-15', eventDate: '2026-10-10',
        supplyDelta: 10000, todayKst: today,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('FUTURE_DATE');
    });

    it('0원 오류', () => {
      const res = computeAmendedTaxInvoice({
        reason: 'RETURN', originalWriteDate: '2026-09-15', eventDate: '2026-10-01',
        supplyDelta: 0, todayKst: today,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('ZERO_AMOUNT');
    });

    it('잘못된 날짜 및 사유 오류', () => {
      const r1 = computeAmendedTaxInvoice({
        reason: 'RETURN', originalWriteDate: 'invalid', eventDate: '2026-10-01',
        supplyDelta: 10000, todayKst: today,
      });
      expect(r1.ok).toBe(false);
      if (!r1.ok) expect(r1.error.code).toBe('INVALID_DATE');

      const r2 = computeAmendedTaxInvoice({
        reason: 'BAD_REASON', originalWriteDate: '2026-09-15', eventDate: '2026-10-01',
        supplyDelta: 10000, todayKst: today,
      });
      expect(r2.ok).toBe(false);
      if (!r2.ok) expect(r2.error.code).toBe('INVALID_REASON');
    });

    it('todayKst 미지정 시 toKstDateString() 기준 오늘 날짜 검증', () => {
      const nowKst = toKstDateString();
      const res = computeAmendedTaxInvoice({
        reason: 'RETURN', originalWriteDate: nowKst, eventDate: nowKst, supplyDelta: 1000,
      });
      expect(res.ok).toBe(true);
    });
  });
});
