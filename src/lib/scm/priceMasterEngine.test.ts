import { describe, it, expect } from 'vitest';
import { recommendBestVendor, isContractValid } from './priceMasterEngine';
import { VendorItemPriceContract } from '@/types/priceMaster';

describe('priceMasterEngine - Vendor Price Master & Best Recommendation', () => {
  const contracts: VendorItemPriceContract[] = [
    {
      id: 'C1',
      item_id: 'RAW-01',
      item_name: '알루미늄 잉곳',
      vendor_id: 'V1',
      vendor_name: '대한금속',
      contract_unit_price: 1200,
      currency: 'KRW',
      moq: 100,
      lead_time_days: 3,
      valid_from: '2026-01-01',
      valid_to: '2026-12-31',
      is_active: true,
    },
    {
      id: 'C2',
      item_id: 'RAW-01',
      item_name: '알루미늄 잉곳',
      vendor_id: 'V2',
      vendor_name: '삼우메탈',
      contract_unit_price: 1050, // 최저가이지만 MOQ 500개
      currency: 'KRW',
      moq: 500,
      lead_time_days: 5,
      valid_from: '2026-01-01',
      valid_to: '2026-12-31',
      is_active: true,
    },
    {
      id: 'C3',
      item_id: 'RAW-01',
      item_name: '알루미늄 잉곳',
      vendor_id: 'V3',
      vendor_name: '한양소재 (만료업체)',
      contract_unit_price: 900,
      currency: 'KRW',
      moq: 10,
      lead_time_days: 2,
      valid_from: '2025-01-01',
      valid_to: '2025-12-31', // 만료됨
      is_active: true,
    },
  ];

  it('계약 유효성 판정: 만료된 계약 필터링', () => {
    expect(isContractValid(contracts[0], '2026-08-31')).toBe(true);
    expect(isContractValid(contracts[2], '2026-08-31')).toBe(false); // 2025년 만료
  });

  it('소량 발주(200개): 삼우메탈 MOQ(500) 미달로 대한금속(@1,200원) 추천', () => {
    const rec = recommendBestVendor(contracts, 200, '2026-08-31');
    expect(rec.bestVendor?.vendor_name).toBe('대한금속');
    expect(rec.bestVendor?.contract_unit_price).toBe(1200);
    expect(rec.totalEstimatedCost).toBe(240000); // 200 * 1200
  });

  it('대량 발주(1,000개): 삼우메탈 MOQ(500) 충족으로 최저가 삼우메탈(@1,050원) 추천 및 절감액 계산', () => {
    const rec = recommendBestVendor(contracts, 1000, '2026-08-31');
    expect(rec.bestVendor?.vendor_name).toBe('삼우메탈');
    expect(rec.bestVendor?.contract_unit_price).toBe(1050);
    expect(rec.totalEstimatedCost).toBe(1050000); // 1000 * 1050
    expect(rec.savingsVsHighest).toBe(150000); // (1200 - 1050) * 1000
  });
});
