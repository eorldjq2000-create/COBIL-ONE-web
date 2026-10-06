import { describe, expect, it } from 'vitest';
import {
  PURGE_GRACE_DAYS,
  RETAINED_COMPANY_SUBCOLLECTIONS,
  COMPANY_TOMBSTONE_FIELDS,
  USER_TOMBSTONE_FIELDS,
  purgeAfterFrom,
  isDue,
  subcollectionsToDelete,
  tombstone,
} from './purgePolicy';

describe('purgePolicy', () => {
  describe('purgeAfterFrom', () => {
    it('now 기준 정확히 90일 후의 시각을 반환한다', () => {
      const now = new Date('2026-10-06T00:00:00.000Z');
      const expected = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
      const result = purgeAfterFrom(now);
      expect(result.getTime()).toBe(expected.getTime());
      expect(PURGE_GRACE_DAYS).toBe(90);
    });
  });

  describe('isDue', () => {
    const baseNow = new Date('2026-10-06T12:00:00.000Z');

    it('과거 Timestamp 유사 객체(.toDate)는 true, 미래는 false', () => {
      const pastTs = {
        toDate: () => new Date('2026-10-06T11:59:59.000Z'),
      };
      const futureTs = {
        toDate: () => new Date('2026-10-06T12:00:01.000Z'),
      };
      expect(isDue(pastTs, baseNow)).toBe(true);
      expect(isDue(futureTs, baseNow)).toBe(false);
    });

    it('과거 Timestamp 유사 객체(seconds 필드)는 true, 미래는 false', () => {
      const pastSec = { seconds: Math.floor(baseNow.getTime() / 1000) - 10 };
      const futureSec = { seconds: Math.floor(baseNow.getTime() / 1000) + 10 };
      expect(isDue(pastSec, baseNow)).toBe(true);
      expect(isDue(futureSec, baseNow)).toBe(false);
    });

    it('Date 객체: 과거는 true, 미래는 false', () => {
      const pastDate = new Date('2026-07-01T00:00:00.000Z');
      const futureDate = new Date('2026-12-31T00:00:00.000Z');
      expect(isDue(pastDate, baseNow)).toBe(true);
      expect(isDue(futureDate, baseNow)).toBe(false);
    });

    it('문자열(ISO 등): 과거는 true, 미래는 false', () => {
      expect(isDue('2026-10-06T11:00:00.000Z', baseNow)).toBe(true);
      expect(isDue('2026-10-06T13:00:00.000Z', baseNow)).toBe(false);
    });

    it('null, undefined, 잘못된 문자열, NaN 등은 false를 반환한다', () => {
      expect(isDue(null, baseNow)).toBe(false);
      expect(isDue(undefined, baseNow)).toBe(false);
      expect(isDue('invalid-date-string', baseNow)).toBe(false);
      expect(isDue({}, baseNow)).toBe(false);
      expect(isDue(NaN, baseNow)).toBe(false);
      expect(isDue({ toDate: () => { throw new Error('fail'); } }, baseNow)).toBe(false);
    });
  });

  describe('subcollectionsToDelete', () => {
    it('processedPayments는 보존 목록이므로 제외하고 나머지만 반환한다', () => {
      const input = [
        'Clients',
        'SalesOrders',
        'processedPayments',
        'WORM_Audit_Logs',
        'Branches',
      ];
      const result = subcollectionsToDelete(input);
      expect(result).toEqual([
        'Clients',
        'SalesOrders',
        'WORM_Audit_Logs',
        'Branches',
      ]);
      expect(result).not.toContain('processedPayments');
      expect(RETAINED_COMPANY_SUBCOLLECTIONS).toContain('processedPayments');
    });

    it('processedPayments가 없으면 원본 목록과 동일하게 유지된다', () => {
      const input = ['Settings', 'TokenLots'];
      expect(subcollectionsToDelete(input)).toEqual(['Settings', 'TokenLots']);
    });
  });

  describe('tombstone', () => {
    it('keep 외 필드를 제거하고 keep 키만 남긴다', () => {
      const companyData = {
        company_code: 'COMP_01',
        company_name: '(주)코빌',
        business_number: '123-45-67890',
        email: 'ceo@cobil.kr',
        secret_key: 'confidential',
        planType: 'ENTERPRISE',
        raw_address: '서울시 강남구',
      };
      const result = tombstone(companyData, COMPANY_TOMBSTONE_FIELDS);
      expect(result).toEqual({
        company_code: 'COMP_01',
        company_name: '(주)코빌',
        business_number: '123-45-67890',
        email: 'ceo@cobil.kr',
      });
      expect(result).not.toHaveProperty('secret_key');
      expect(result).not.toHaveProperty('planType');
    });

    it('data에 없는 키는 결과에서 생략된다', () => {
      const partialData = {
        company_code: 'COMP_02',
        company_name: '(주)테스트',
      };
      const result = tombstone(partialData, COMPANY_TOMBSTONE_FIELDS);
      expect(result).toEqual({
        company_code: 'COMP_02',
        company_name: '(주)테스트',
      });
      expect('business_number' in result).toBe(false);
      expect('email' in result).toBe(false);
    });

    it('사용자 톰스톤 필드 추출을 지원한다', () => {
      const userData = {
        uid: 'user_123',
        company_code: 'COMP_01',
        status: 'WITHDRAWN',
        withdrawn_at: '2026-07-01T00:00:00.000Z',
        email: 'user@example.com',
        user_name: '홍길동',
        phone: '010-1234-5678',
      };
      const result = tombstone(userData, USER_TOMBSTONE_FIELDS);
      expect(result).toEqual({
        uid: 'user_123',
        company_code: 'COMP_01',
        status: 'WITHDRAWN',
        withdrawn_at: '2026-07-01T00:00:00.000Z',
      });
      expect(result).not.toHaveProperty('email');
      expect(result).not.toHaveProperty('user_name');
      expect(result).not.toHaveProperty('phone');
    });
  });
});
