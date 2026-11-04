import { describe, it, expect } from 'vitest';
import {
  calculateSlaDue,
  getSlaStatus,
  formatSlaRemaining,
} from './slaCalculator';
import { KST_OFFSET_MS } from '@/lib/kst';

function makeKstDate(year: number, month: number, day: number, hour: number, minute = 0): Date {
  const utc = new Date(Date.UTC(year, month - 1, day, hour, minute));
  return new Date(utc.getTime() - KST_OFFSET_MS);
}

describe('slaCalculator', () => {
  it('calculates same-day SLA for urgent priority within business hours', () => {
    // 2026-11-04 (수요일) 10:00 KST -> 4시간 후 -> 14:00 KST
    const start = makeKstDate(2026, 11, 4, 10, 0);
    const due = calculateSlaDue(start, 'URGENT');

    const dueKst = new Date(due.getTime() + KST_OFFSET_MS);
    expect(dueKst.getUTCFullYear()).toBe(2026);
    expect(dueKst.getUTCMonth()).toBe(10); // 11월 (0-indexed 10)
    expect(dueKst.getUTCDate()).toBe(4);
    expect(dueKst.getUTCHours()).toBe(14);
    expect(dueKst.getUTCMinutes()).toBe(0);
  });

  it('rolls over to next business day morning when exceeding 18:00 KST', () => {
    // 2026-11-04 (수요일) 16:00 KST -> 4시간 필요 (당일 2시간 + 익일 2시간) -> 2026-11-05 11:00 KST
    const start = makeKstDate(2026, 11, 4, 16, 0);
    const due = calculateSlaDue(start, 'URGENT');

    const dueKst = new Date(due.getTime() + KST_OFFSET_MS);
    expect(dueKst.getUTCDate()).toBe(5);
    expect(dueKst.getUTCHours()).toBe(11);
  });

  it('skips weekend when crossing Friday cutoff', () => {
    // 2026-11-06 (금요일) 16:00 KST -> 4시간 필요 (금요일 2시간 + 월요일 2시간) -> 2026-11-09 11:00 KST
    const start = makeKstDate(2026, 11, 6, 16, 0);
    const due = calculateSlaDue(start, 'URGENT');

    const dueKst = new Date(due.getTime() + KST_OFFSET_MS);
    expect(dueKst.getUTCDate()).toBe(9); // 11월 9일 (월요일)
    expect(dueKst.getUTCHours()).toBe(11);
  });

  it('determines SlaStatus correctly for resolved tickets', () => {
    const due = '2026-11-04T18:00:00.000Z';
    const before = '2026-11-04T17:00:00.000Z';
    const after = '2026-11-04T19:00:00.000Z';

    expect(getSlaStatus(due, before)).toBe('MET');
    expect(getSlaStatus(due, after)).toBe('BREACHED');
  });

  it('determines SlaStatus for open tickets', () => {
    const due = new Date(Date.now() + 3600 * 1000).toISOString(); // 1시간 후
    const farDue = new Date(Date.now() + 10 * 3600 * 1000).toISOString(); // 10시간 후
    const pastDue = new Date(Date.now() - 3600 * 1000).toISOString(); // 1시간 전

    expect(getSlaStatus(pastDue)).toBe('BREACHED');
    expect(getSlaStatus(due)).toBe('APPROACHING');
    expect(getSlaStatus(farDue)).toBe('ON_TRACK');
  });

  it('formats SLA remaining time strings', () => {
    const future = new Date(Date.now() + 90 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    expect(formatSlaRemaining(future)).toContain('남음');
    expect(formatSlaRemaining(past)).toContain('초과');
  });
});
