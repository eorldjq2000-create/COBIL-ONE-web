import { describe, it, expect } from 'vitest';
import { fxSettlement } from './fxSettlement';

describe('fxSettlement (수입 외환차손익 계산 엔진)', () => {
  it('FLOW 예시: 발주 1380 -> 결제 1395 환율 상승 시 외환차손 발생', () => {
    const result = fxSettlement(1380, 1395, 10000, 'USD', '2026-11-04');

    expect(result.booking_amount_krw).toBe(13800000);
    expect(result.settlement_amount_krw).toBe(13950000);
    expect(result.fx_diff_krw).toBe(-150000);
    expect(result.fx_type).toBe('FX_LOSS');
    expect(result.fx_account_code).toBe('952');
    expect(result.fx_account_name).toBe('외환차손');
    expect(result.settled_date).toBe('2026-11-04');
  });

  it('환율 하락 시: 발주 1380 -> 결제 1350 환율 하락 시 외환차익 발생', () => {
    const result = fxSettlement(1380, 1350, 10000, 'USD');

    expect(result.booking_amount_krw).toBe(13800000);
    expect(result.settlement_amount_krw).toBe(13500000);
    expect(result.fx_diff_krw).toBe(300000);
    expect(result.fx_type).toBe('FX_GAIN');
    expect(result.fx_account_code).toBe('907');
    expect(result.fx_account_name).toBe('외환차익');
  });

  it('환율 변동 없음: 1380 -> 1380', () => {
    const result = fxSettlement(1380, 1380, 5000, 'USD');

    expect(result.fx_diff_krw).toBe(0);
    expect(result.fx_type).toBe('EVEN');
    expect(result.fx_account_code).toBe('0000');
  });

  it('JPY 100엔 단위 환율 계산이 올바르게 동작해야 한다', () => {
    // 100,000 JPY at 900 KRW/100JPY -> booking 900,000 KRW
    // at 950 KRW/100JPY -> settlement 950,000 KRW -> loss 50,000 KRW
    const result = fxSettlement(900, 950, 100000, 'JPY');

    expect(result.booking_amount_krw).toBe(900000);
    expect(result.settlement_amount_krw).toBe(950000);
    expect(result.fx_diff_krw).toBe(-50000);
    expect(result.fx_type).toBe('FX_LOSS');
  });
});
