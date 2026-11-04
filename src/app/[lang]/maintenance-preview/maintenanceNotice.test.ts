import { describe, it, expect } from 'vitest';
import {
  formatKstDateTime,
  findNoticeSchedule,
  ScheduleItem,
} from '@/components/layout/MaintenanceNoticeBanner';

describe('Maintenance Notice Banner & Preview Logic', () => {
  describe('formatKstDateTime', () => {
    it('formats ISO string to KST date time format', () => {
      const formatted = formatKstDateTime('2026-11-05T02:00:00.000Z');
      expect(typeof formatted).toBe('string');
      expect(formatted).not.toBe('2026-11-05T02:00:00.000Z');
    });

    it('returns raw value for invalid date string', () => {
      expect(formatKstDateTime('invalid')).toBe('invalid');
    });
  });

  describe('findNoticeSchedule', () => {
    const schedules: ScheduleItem[] = [
      {
        id: 'sched_1',
        starts_at: '2026-11-05T03:00:00.000Z',
        ends_at: '2026-11-05T05:00:00.000Z',
        message: '정기 점검',
        notice_hours_before: 24,
        status: 'SCHEDULED',
      },
      {
        id: 'sched_cancelled',
        starts_at: '2026-11-05T02:00:00.000Z',
        ends_at: '2026-11-05T04:00:00.000Z',
        message: '취소된 점검',
        notice_hours_before: 24,
        status: 'CANCELLED',
      },
    ];

    it('returns null if maintenance mode is already active', () => {
      const now = new Date('2026-11-04T12:00:00.000Z').getTime();
      const result = findNoticeSchedule(schedules, true, now);
      expect(result).toBeNull();
    });

    it('returns null if outside pre-notice window (before 24h)', () => {
      const now = new Date('2026-11-03T01:00:00.000Z').getTime();
      const result = findNoticeSchedule(schedules, false, now);
      expect(result).toBeNull();
    });

    it('returns null if current time is already after starts_at', () => {
      const now = new Date('2026-11-05T03:00:01.000Z').getTime();
      const result = findNoticeSchedule(schedules, false, now);
      expect(result).toBeNull();
    });

    it('returns schedule when within pre-notice window (e.g. 10 hours before)', () => {
      const now = new Date('2026-11-04T17:00:00.000Z').getTime();
      const result = findNoticeSchedule(schedules, false, now);
      expect(result).not.toBeNull();
      expect(result?.id).toBe('sched_1');
    });

    it('ignores CANCELLED schedules even if in notice window', () => {
      const cancelledOnly: ScheduleItem[] = [
        {
          id: 'c1',
          starts_at: '2026-11-05T02:00:00.000Z',
          ends_at: '2026-11-05T04:00:00.000Z',
          notice_hours_before: 24,
          status: 'CANCELLED',
        },
      ];
      const now = new Date('2026-11-04T12:00:00.000Z').getTime();
      expect(findNoticeSchedule(cancelledOnly, false, now)).toBeNull();
    });
  });
});
