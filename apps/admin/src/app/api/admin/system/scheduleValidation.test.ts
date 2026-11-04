import { describe, it, expect } from 'vitest';
import {
  validateScheduleWindow,
  checkScheduleOverlap,
  parseValidDate,
  MaintenanceSchedule,
} from './scheduleValidation';

describe('scheduleValidation pure helpers', () => {
  describe('parseValidDate', () => {
    it('returns Date for valid ISO string', () => {
      const d = parseValidDate('2026-11-05T02:00:00+09:00');
      expect(d).toBeInstanceOf(Date);
      expect(d?.toISOString()).toBeDefined();
    });

    it('returns null for invalid string or non-string', () => {
      expect(parseValidDate('not-a-date')).toBeNull();
      expect(parseValidDate(null)).toBeNull();
      expect(parseValidDate(undefined)).toBeNull();
    });
  });

  describe('validateScheduleWindow', () => {
    it('accepts valid start < end window', () => {
      const res = validateScheduleWindow('2026-11-05T02:00:00Z', '2026-11-05T04:00:00Z', 24);
      expect(res.valid).toBe(true);
      expect(res.error).toBeUndefined();
    });

    it('rejects invalid timestamp format', () => {
      const res = validateScheduleWindow('invalid', '2026-11-05T04:00:00Z');
      expect(res.valid).toBe(false);
      expect(res.error).toBe('INVALID_TIMESTAMP');
    });

    it('rejects start == end', () => {
      const res = validateScheduleWindow('2026-11-05T02:00:00Z', '2026-11-05T02:00:00Z');
      expect(res.valid).toBe(false);
      expect(res.error).toBe('INVALID_WINDOW_START_GE_END');
    });

    it('rejects start > end', () => {
      const res = validateScheduleWindow('2026-11-05T05:00:00Z', '2026-11-05T02:00:00Z');
      expect(res.valid).toBe(false);
      expect(res.error).toBe('INVALID_WINDOW_START_GE_END');
    });

    it('rejects negative notice_hours_before', () => {
      const res = validateScheduleWindow('2026-11-05T02:00:00Z', '2026-11-05T04:00:00Z', -1);
      expect(res.valid).toBe(false);
      expect(res.error).toBe('INVALID_NOTICE_HOURS');
    });
  });

  describe('checkScheduleOverlap', () => {
    const existing: MaintenanceSchedule[] = [
      {
        id: 'sch_1',
        starts_at: '2026-11-05T02:00:00Z',
        ends_at: '2026-11-05T04:00:00Z',
        message: '정기 점검 1',
        notice_hours_before: 24,
        status: 'SCHEDULED',
      },
      {
        id: 'sch_2',
        starts_at: '2026-11-05T05:00:00Z',
        ends_at: '2026-11-05T07:00:00Z',
        message: '취소된 점검',
        notice_hours_before: 24,
        status: 'CANCELLED',
      },
      {
        id: 'sch_3',
        starts_at: '2026-11-04T01:00:00Z',
        ends_at: '2026-11-04T03:00:00Z',
        message: '완료된 점검',
        notice_hours_before: 24,
        status: 'DONE',
      },
    ];

    it('detects partial overlap (starts before, ends inside)', () => {
      const res = checkScheduleOverlap(
        { starts_at: '2026-11-05T01:00:00Z', ends_at: '2026-11-05T03:00:00Z' },
        existing
      );
      expect(res.overlaps).toBe(true);
      expect(res.conflictingSchedule?.id).toBe('sch_1');
    });

    it('detects enclosure overlap (enclosing existing window)', () => {
      const res = checkScheduleOverlap(
        { starts_at: '2026-11-05T01:00:00Z', ends_at: '2026-11-05T05:00:00Z' },
        existing
      );
      expect(res.overlaps).toBe(true);
      expect(res.conflictingSchedule?.id).toBe('sch_1');
    });

    it('detects interior overlap (completely inside existing window)', () => {
      const res = checkScheduleOverlap(
        { starts_at: '2026-11-05T02:30:00Z', ends_at: '2026-11-05T03:30:00Z' },
        existing
      );
      expect(res.overlaps).toBe(true);
      expect(res.conflictingSchedule?.id).toBe('sch_1');
    });

    it('allows non-overlapping schedule after existing window', () => {
      const res = checkScheduleOverlap(
        { starts_at: '2026-11-05T04:00:00Z', ends_at: '2026-11-05T05:00:00Z' },
        existing
      );
      expect(res.overlaps).toBe(false);
    });

    it('allows non-overlapping schedule before existing window', () => {
      const res = checkScheduleOverlap(
        { starts_at: '2026-11-05T00:00:00Z', ends_at: '2026-11-05T02:00:00Z' },
        existing
      );
      expect(res.overlaps).toBe(false);
    });

    it('ignores CANCELLED and DONE schedules during overlap check', () => {
      // Overlaps with sch_2 (CANCELLED) and sch_3 (DONE)
      const res2 = checkScheduleOverlap(
        { starts_at: '2026-11-05T05:30:00Z', ends_at: '2026-11-05T06:30:00Z' },
        existing
      );
      expect(res2.overlaps).toBe(false);

      const res3 = checkScheduleOverlap(
        { starts_at: '2026-11-04T01:30:00Z', ends_at: '2026-11-04T02:30:00Z' },
        existing
      );
      expect(res3.overlaps).toBe(false);
    });

    it('ignores itself when candidate id matches existing id', () => {
      const res = checkScheduleOverlap(
        { id: 'sch_1', starts_at: '2026-11-05T02:00:00Z', ends_at: '2026-11-05T04:00:00Z' },
        existing
      );
      expect(res.overlaps).toBe(false);
    });
  });
});
