import { describe, it, expect } from 'vitest';
import { planModification, OriginalInvoiceInput } from './modification';

describe('taxInvoice/modification (시험 3: 수정발행 6사유)', () => {
  const sampleOriginal: OriginalInvoiceInput = {
    id: 'inv-100',
    write_date: '2026-09-01',
    supply_amount: 1000000,
    tax_amount: 100000,
    nts_confirm_no: '20260901-41000000-11112222',
  };

  it('사유 1: 기재사항 착오정정 -> 2장 (원본 음수 1장 + 바른 내용 1장, 원본 작성일)', () => {
    const res = planModification(sampleOriginal, 1, {
      corrected_supply: 1200000,
      corrected_tax: 120000,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.documents).toHaveLength(2);
    // 1장: 원본 음수
    expect(res.documents[0].modify_code).toBe(1);
    expect(res.documents[0].modify_idx).toBe(0);
    expect(res.documents[0].write_date).toBe('2026-09-01');
    expect(res.documents[0].supply_amount).toBe(-1000000);
    expect(res.documents[0].tax_amount).toBe(-100000);

    // 2장: 정정 내용
    expect(res.documents[1].modify_code).toBe(1);
    expect(res.documents[1].modify_idx).toBe(1);
    expect(res.documents[1].write_date).toBe('2026-09-01');
    expect(res.documents[1].supply_amount).toBe(1200000);
    expect(res.documents[1].tax_amount).toBe(120000);
  });

  it('사유 2: 공급가액 변동 -> 1장 (변동일자, 증감분)', () => {
    const res = planModification(sampleOriginal, 2, {
      change_supply: 200000,
      change_date: '2026-09-20',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.documents).toHaveLength(1);
    expect(res.documents[0].modify_code).toBe(2);
    expect(res.documents[0].write_date).toBe('2026-09-20');
    expect(res.documents[0].supply_amount).toBe(200000);
    expect(res.documents[0].tax_amount).toBe(20000);
  });

  it('사유 2: 공급가액 감소가 원본 초과 시 거부 (MODIFY_EXCEEDS_ORIGINAL)', () => {
    const res = planModification(sampleOriginal, 2, {
      change_supply: -1500000, // 원본 1,000,000 초과
      change_date: '2026-09-20',
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe('MODIFY_EXCEEDS_ORIGINAL');
  });

  it('사유 3: 환입 -> 1장 (환입일자, 음수 공급가)', () => {
    const res = planModification(sampleOriginal, 3, {
      return_supply: 300000,
      return_date: '2026-09-15',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.documents).toHaveLength(1);
    expect(res.documents[0].modify_code).toBe(3);
    expect(res.documents[0].write_date).toBe('2026-09-15');
    expect(res.documents[0].supply_amount).toBe(-300000);
    expect(res.documents[0].tax_amount).toBe(-30000);
  });

  it('사유 3: 환입 합계가 원본 초과 시 거부 (MODIFY_EXCEEDS_ORIGINAL)', () => {
    const res = planModification(sampleOriginal, 3, {
      return_supply: 1200000, // 원본 1,000,000 초과
      return_date: '2026-09-15',
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe('MODIFY_EXCEEDS_ORIGINAL');
  });

  it('사유 4: 계약의 해제 -> 1장 (해제일자, 원본 전액 음수)', () => {
    const res = planModification(sampleOriginal, 4, {
      cancel_date: '2026-09-25',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.documents).toHaveLength(1);
    expect(res.documents[0].modify_code).toBe(4);
    expect(res.documents[0].write_date).toBe('2026-09-25');
    expect(res.documents[0].supply_amount).toBe(-1000000);
    expect(res.documents[0].tax_amount).toBe(-100000);
  });

  it('사유 5: 내국신용장 사후 개설 -> 2장 (원본 음수 1장 + 영세율 1장, 세액 0)', () => {
    const res = planModification(sampleOriginal, 5, {
      letter_of_credit_date: '2026-09-10',
      zero_tax_rate: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.documents).toHaveLength(2);
    expect(res.documents[0].modify_code).toBe(5);
    expect(res.documents[0].supply_amount).toBe(-1000000);
    expect(res.documents[0].tax_amount).toBe(-100000);

    expect(res.documents[1].modify_code).toBe(5);
    expect(res.documents[1].tax_type).toBe('ZERO_TAX');
    expect(res.documents[1].supply_amount).toBe(1000000);
    expect(res.documents[1].tax_amount).toBe(0);
  });

  it('사유 5: 영세율 정보 누락 시 거부 (ZERO_TAX_RATE_REQUIRED)', () => {
    const res = planModification(sampleOriginal, 5, {
      zero_tax_rate: false,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe('ZERO_TAX_RATE_REQUIRED');
  });

  it('사유 6: 착오에 의한 이중발급 -> 1장 (원본 전액 음수, 원본 작성일)', () => {
    const res = planModification(sampleOriginal, 6);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.documents).toHaveLength(1);
    expect(res.documents[0].modify_code).toBe(6);
    expect(res.documents[0].write_date).toBe('2026-09-01');
    expect(res.documents[0].supply_amount).toBe(-1000000);
    expect(res.documents[0].tax_amount).toBe(-100000);
  });
});
