import { describe, it, expect } from 'vitest';
import {
  KOREA_WEATHER_REGIONS,
  DEFAULT_WEATHER_REGION,
  findWeatherRegion,
  findRegionByName,
} from './regions';

describe('weather regions', () => {
  it('contains exactly 17 regions with no duplicate codes', () => {
    expect(KOREA_WEATHER_REGIONS.length).toBe(17);
    const codes = KOREA_WEATHER_REGIONS.map((r) => r.code);
    const uniqueCodes = new Set(codes);
    expect(uniqueCodes.size).toBe(17);
  });

  it('has DEFAULT_WEATHER_REGION defined and existing in the list', () => {
    expect(DEFAULT_WEATHER_REGION).toBe('seoul');
    const defaultRegion = findWeatherRegion(DEFAULT_WEATHER_REGION);
    expect(defaultRegion).toBeDefined();
    expect(defaultRegion?.name).toBe('서울');
  });

  it('finds region by code correctly and returns undefined for unknown code', () => {
    const busan = findWeatherRegion('busan');
    expect(busan).toBeDefined();
    expect(busan?.name).toBe('부산');
    expect(busan?.lat).toBe(35.1796);
    expect(busan?.lon).toBe(129.0756);

    expect(findWeatherRegion('unknown')).toBeUndefined();
    expect(findWeatherRegion('')).toBeUndefined();
  });

  it('finds region by name in text', () => {
    const matchBusan = findRegionByName('부산 날씨');
    expect(matchBusan).toBeDefined();
    expect(matchBusan?.code).toBe('busan');

    const matchJeju = findRegionByName('오늘 제주도 날씨 어때?');
    expect(matchJeju).toBeDefined();
    expect(matchJeju?.code).toBe('jeju');

    const matchGyeonggi = findRegionByName('경기 수원 날씨');
    expect(matchGyeonggi).toBeDefined();
    expect(matchGyeonggi?.code).toBe('gyeonggi');

    expect(findRegionByName('외국 날씨')).toBeUndefined();
    expect(findRegionByName('')).toBeUndefined();
  });
});
