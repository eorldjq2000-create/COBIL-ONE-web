import { describe, expect, it } from 'vitest';
import { classifyLogisticsRegion } from './regionClassifier';

describe('logistics/regionClassifier', () => {
  it('classifies Capital area (Seoul/Gyeonggi/Incheon) correctly', () => {
    const res = classifyLogisticsRegion('서울특별시 강남구 테헤란로 123', '06234');
    expect(res.regionCode).toBe('CAPITAL');
    expect(res.estimatedDeliveryDays).toBe(1);
    expect(res.baseFreightFee).toBe(3500);
    expect(res.isIslandOrRemote).toBe(false);
  });

  it('classifies Jeju Island and remote regions correctly', () => {
    const res = classifyLogisticsRegion('제주특별자치도 제주시 첨단로 242', '63309');
    expect(res.regionCode).toBe('JEJU_ISLAND');
    expect(res.estimatedDeliveryDays).toBe(3);
    expect(res.baseFreightFee).toBe(7000);
    expect(res.isIslandOrRemote).toBe(true);
  });

  it('classifies Yeongnam region (Busan, Daegu, Gyeongsang) correctly', () => {
    const res = classifyLogisticsRegion('부산광역시 해운대구 센텀중앙로 55', '48058');
    expect(res.regionCode).toBe('YEONGNAM');
    expect(res.estimatedDeliveryDays).toBe(2);
    expect(res.baseFreightFee).toBe(4500);
  });

  it('classifies Honam region (Gwangju, Jeolla) correctly', () => {
    const res = classifyLogisticsRegion('광주광역시 서구 내방로 111', '61928');
    expect(res.regionCode).toBe('HONAM');
    expect(res.estimatedDeliveryDays).toBe(2);
    expect(res.baseFreightFee).toBe(4500);
  });

  it('classifies Chungcheong region (Daejeon, Sejong, Chungcheong) correctly', () => {
    const res = classifyLogisticsRegion('대전광역시 유성구 대덕대로 481', '34126');
    expect(res.regionCode).toBe('CHUNGCHEONG');
    expect(res.estimatedDeliveryDays).toBe(1);
    expect(res.baseFreightFee).toBe(4000);
  });
});
