import { describe, it, expect } from 'vitest';
import { isModuleAllowed, toEpochMs } from './trialRule';

describe('toEpochMs', () => {
  it('다양한 날짜 및 타임스탬프 타입을 epoch ms로 변환한다', () => {
    expect(toEpochMs(null)).toBeNull();
    expect(toEpochMs(undefined)).toBeNull();
    expect(toEpochMs(1700000000000)).toBe(1700000000000);
    const d = new Date('2026-09-25T12:00:00Z');
    expect(toEpochMs(d)).toBe(d.getTime());
    const iso = '2026-09-25T12:00:00.000Z';
    expect(toEpochMs(iso)).toBe(new Date(iso).getTime());
    expect(toEpochMs({ seconds: 1700000000, nanoseconds: 500000000 })).toBe(1700000000500);
    expect(toEpochMs({ toDate: () => new Date('2026-01-01T00:00:00Z') })).toBe(new Date('2026-01-01T00:00:00Z').getTime());
    expect(toEpochMs('invalid')).toBeNull();
    expect(toEpochMs({})).toBeNull();
  });
});

describe('isModuleAllowed', () => {
  const baseNow = 1700000000000;
  const dayMs = 24 * 60 * 60 * 1000;

  it('admin 역할이면 무조건 true다', () => {
    expect(isModuleAllowed({ role: 'admin', subscriptionStatus: 'EXPIRED', now: baseNow })).toBe(true);
  });

  describe('TRIAL 상태', () => {
    it('trial_ends_at 미래면 true, 과거 또는 없으면 false', () => {
      expect(isModuleAllowed({ subscriptionStatus: 'TRIAL', trial_ends_at: baseNow + 1000, now: baseNow })).toBe(true);
      expect(isModuleAllowed({ subscriptionStatus: 'TRIAL', trial_ends_at: baseNow - 1000, now: baseNow })).toBe(false);
      expect(isModuleAllowed({ subscriptionStatus: 'TRIAL', now: baseNow })).toBe(false);
    });
  });

  describe('상태 없음 또는 FREE (14일 무료 체험)', () => {
    it('상태 미설정: 생성 3일 전(true), 20일 전(false)', () => {
      expect(isModuleAllowed({ created_at: baseNow - (3 * dayMs), now: baseNow })).toBe(true);
      expect(isModuleAllowed({ created_at: baseNow - (20 * dayMs), now: baseNow })).toBe(false);
    });

    it('FREE: 생성 3일 전(true), 20일 전(false)', () => {
      expect(isModuleAllowed({ subscriptionStatus: 'FREE', created_at: baseNow - (3 * dayMs), now: baseNow })).toBe(true);
      expect(isModuleAllowed({ subscriptionStatus: 'FREE', created_at: baseNow - (20 * dayMs), now: baseNow })).toBe(false);
    });

    it('created_at 없음이면 false', () => {
      expect(isModuleAllowed({ subscriptionStatus: 'FREE', now: baseNow })).toBe(false);
      expect(isModuleAllowed({ now: baseNow })).toBe(false);
    });

    it('정확히 14일 경계는 false다', () => {
      expect(isModuleAllowed({ subscriptionStatus: 'FREE', created_at: baseNow - (14 * dayMs), now: baseNow })).toBe(false);
    });
  });

  describe('ACTIVE 상태', () => {
    it('moduleStatus가 ACTIVE 또는 TRIAL이면 true, 그 외 false', () => {
      expect(isModuleAllowed({ subscriptionStatus: 'ACTIVE', moduleStatus: 'ACTIVE', now: baseNow })).toBe(true);
      expect(isModuleAllowed({ subscriptionStatus: 'ACTIVE', moduleStatus: 'TRIAL', now: baseNow })).toBe(true);
      expect(isModuleAllowed({ subscriptionStatus: 'ACTIVE', now: baseNow })).toBe(false);
      expect(isModuleAllowed({ subscriptionStatus: 'ACTIVE', moduleStatus: 'EXPIRED', now: baseNow })).toBe(false);
    });
  });

  describe('CANCELED 상태', () => {
    it('종료일이 미래이고 모듈이 ACTIVE/TRIAL이면 true, 과거면 false', () => {
      expect(isModuleAllowed({
        subscriptionStatus: 'CANCELED', subscription_end_date: baseNow + 1000, moduleStatus: 'ACTIVE', now: baseNow
      })).toBe(true);
      expect(isModuleAllowed({
        subscriptionStatus: 'CANCELED', subscription_end_date: baseNow + 1000, moduleStatus: 'TRIAL', now: baseNow
      })).toBe(true);
      expect(isModuleAllowed({
        subscriptionStatus: 'CANCELED', subscription_end_date: baseNow + 1000, now: baseNow
      })).toBe(false);
      expect(isModuleAllowed({
        subscriptionStatus: 'CANCELED', subscription_end_date: baseNow - 1000, moduleStatus: 'ACTIVE', now: baseNow
      })).toBe(false);
    });
  });

  describe('EXPIRED 및 알 수 없는 상태', () => {
    it('EXPIRED 또는 알 수 없는 상태는 false', () => {
      expect(isModuleAllowed({ subscriptionStatus: 'EXPIRED', moduleStatus: 'ACTIVE', now: baseNow })).toBe(false);
      expect(isModuleAllowed({ subscriptionStatus: 'UNKNOWN', moduleStatus: 'ACTIVE', now: baseNow })).toBe(false);
    });
  });
});
