import { describe, it, expect } from 'vitest';
import { INVITE_PII_RETENTION_DAYS, shouldPurgeInvite } from './inviteRetention';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-10-03T00:00:00Z');
const expiredDaysAgo = (d: number) => ({ toDate: () => new Date(now.getTime() - d * DAY) });

describe('shouldPurgeInvite', () => {
  it('보존 기간은 90일', () => {
    expect(INVITE_PII_RETENTION_DAYS).toBe(90);
  });
  it('만료 29일 경과 PENDING 은 유지', () => {
    expect(shouldPurgeInvite({ status: 'PENDING', expires_at: expiredDaysAgo(29) }, now)).toBe(false);
  });
  it('만료 31일 경과 PENDING 은 유지 (90일 이내)', () => {
    expect(shouldPurgeInvite({ status: 'PENDING', expires_at: expiredDaysAgo(31) }, now)).toBe(false);
  });
  it('만료 후 89일 → false, 91일 → true', () => {
    expect(shouldPurgeInvite({ status: 'PENDING', expires_at: expiredDaysAgo(89) }, now)).toBe(false);
    expect(shouldPurgeInvite({ status: 'PENDING', expires_at: expiredDaysAgo(91) }, now)).toBe(true);
  });
  it('ACCEPTED·CANCELLED 는 false', () => {
    expect(shouldPurgeInvite({ status: 'ACCEPTED', expires_at: expiredDaysAgo(60) }, now)).toBe(false);
    expect(shouldPurgeInvite({ status: 'CANCELLED', expires_at: expiredDaysAgo(60) }, now)).toBe(false);
  });
  it('expires_at 없으면 false', () => {
    expect(shouldPurgeInvite({ status: 'PENDING' }, now)).toBe(false);
    expect(shouldPurgeInvite({ status: 'PENDING', expires_at: null }, now)).toBe(false);
  });
});
