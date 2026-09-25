import { describe, expect, it } from 'vitest';
import { classifyMerchant } from './cardClassifier';
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';

describe('src/lib/cardClassifier', () => {
  it('classifies Starbucks to 811 복리후생비', () => {
    const result = classifyMerchant('스타벅스');
    expect(result.code).toBe('811');
    expect(result.name).toBe('복리후생비');
  });

  it('classifies Daiso to 830 소모품비', () => {
    const result = classifyMerchant('다이소');
    expect(result.code).toBe('830');
    expect(result.name).toBe('소모품비');
  });

  it('classifies Naver Ad to 833 광고선전비', () => {
    const result = classifyMerchant('네이버광고');
    expect(result.code).toBe('833');
    expect(result.name).toBe('광고선전비');
  });

  it('classifies unknown merchant to fallback 848 잡비', () => {
    const result = classifyMerchant('모르는 가맹점 98765');
    expect(result.code).toBe('848');
    expect(result.name).toBe('잡비');
  });

  it('ensures all classified return codes exist in ACCOUNT_CHART', () => {
    const sampleMerchants = [
      '스타벅스 강남점',
      '김밥천국 역삼점',
      '카카오T 택시',
      '코레일 KTX',
      '다이소 홍대점',
      '위워크 강남역',
      '강남구청 여권과',
      '교보문고 광화문',
      '네이버광고 비즈머니',
      '토스페이먼츠 결제대행수수료',
      '미식별가맹점0001',
    ];

    const chartCodes = new Set(ACCOUNT_CHART.map((a) => a.code));

    for (const merchant of sampleMerchants) {
      const { code, name } = classifyMerchant(merchant);
      expect(chartCodes.has(code)).toBe(true);
      const matched = ACCOUNT_CHART.find((a) => a.code === code);
      expect(matched?.name).toBe(name);
    }
  });
});
