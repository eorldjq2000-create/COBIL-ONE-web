import { describe, expect, it } from 'vitest';
import { autoMap } from './importColumns';

describe('importColumns - location code alias mapping', () => {
  it('헤더 "위치코드" 가 location 필드로 자동 매핑된다', () => {
    const mapping = autoMap(['위치코드']);
    expect(mapping['위치코드']).toBe('location');
  });

  it('헤더 "location_code" 가 location 필드로 자동 매핑된다', () => {
    const mapping = autoMap(['location_code']);
    expect(mapping['location_code']).toBe('location');
  });

  it('기존 "위치" 매핑이 정상 유지된다', () => {
    const mapping = autoMap(['위치']);
    expect(mapping['위치']).toBe('location');
  });

  it('기타 기존 위치 별칭(보관위치, 창고위치, 로케이션, location) 매핑이 유지된다', () => {
    expect(autoMap(['보관위치'])['보관위치']).toBe('location');
    expect(autoMap(['창고위치'])['창고위치']).toBe('location');
    expect(autoMap(['로케이션'])['로케이션']).toBe('location');
    expect(autoMap(['location'])['location']).toBe('location');
  });
});
