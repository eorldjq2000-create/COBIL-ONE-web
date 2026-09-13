import { describe, expect, it } from 'vitest';
import { calibrationStatus, DUE_SOON_DAYS } from './calibrationStatus';

describe('calibrationStatus', () => {
  const baseNow = new Date('2026-09-13T12:00:00.000Z');

  it('exports DUE_SOON_DAYS as 30', () => {
    expect(DUE_SOON_DAYS).toBe(30);
  });

  it('returns "none" when nextDueAt is null or undefined', () => {
    expect(calibrationStatus(null, baseNow)).toBe('none');
    expect(calibrationStatus(undefined as any, baseNow)).toBe('none');
  });

  it('returns "ok" when nextDueAt is 31 days ahead (> 30 days)', () => {
    const nextDue = new Date(baseNow.getTime() + 31 * 24 * 60 * 60 * 1000);
    expect(calibrationStatus(nextDue, baseNow)).toBe('ok');
  });

  it('returns "due_soon" when nextDueAt is exactly 30 days ahead (<= 30 days)', () => {
    const nextDue = new Date(baseNow.getTime() + 30 * 24 * 60 * 60 * 1000);
    expect(calibrationStatus(nextDue, baseNow)).toBe('due_soon');
  });

  it('returns "due_soon" when nextDueAt is today / 0 days ahead', () => {
    const nextDue = new Date(baseNow.getTime());
    expect(calibrationStatus(nextDue, baseNow)).toBe('due_soon');
  });

  it('returns "overdue" when nextDueAt is 1 day in the past (-1 day)', () => {
    const nextDue = new Date(baseNow.getTime() - 1 * 24 * 60 * 60 * 1000);
    expect(calibrationStatus(nextDue, baseNow)).toBe('overdue');
  });

  it('handles fractional days correctly (e.g. 5 days ahead is due_soon)', () => {
    const nextDue = new Date(baseNow.getTime() + 5.5 * 24 * 60 * 60 * 1000);
    expect(calibrationStatus(nextDue, baseNow)).toBe('due_soon');
  });

  it('returns "out_of_service" when instStatus is "out_of_service" regardless of nextDueAt', () => {
    const futureDue = new Date(baseNow.getTime() + 100 * 24 * 60 * 60 * 1000);
    expect(calibrationStatus(futureDue, baseNow, 'out_of_service')).toBe('out_of_service');
    expect(calibrationStatus(null, baseNow, 'out_of_service')).toBe('out_of_service');
    const pastDue = new Date(baseNow.getTime() - 10 * 24 * 60 * 60 * 1000);
    expect(calibrationStatus(pastDue, baseNow, 'out_of_service')).toBe('out_of_service');
  });
});
