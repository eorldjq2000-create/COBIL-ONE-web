import { describe, it, expect } from 'vitest';
import {
  validateOeeRecord,
  sumMicroStopMinutes,
  averageOee,
  OeeRecordInput,
} from './oeeRecords';

describe('oeeRecords validation and helpers', () => {
  const validRecord: OeeRecordInput = {
    equipment_id: 'EQ-01',
    date: '2026-10-08',
    planned_minutes: 480,
    downtime_minutes: 30,
    ideal_cycle_seconds: 12.5,
    total_pieces: 1000,
    good_pieces: 980,
  };

  it('validates a completely valid record without errors', () => {
    const errors = validateOeeRecord(validRecord, '2026-10-08');
    expect(errors).toEqual([]);
  });

  it('detects invalid equipment_id', () => {
    expect(validateOeeRecord({ ...validRecord, equipment_id: '' })).toContain('INVALID_EQUIPMENT_ID');
    expect(validateOeeRecord({ ...validRecord, equipment_id: '   ' })).toContain('INVALID_EQUIPMENT_ID');
    expect(validateOeeRecord({ ...validRecord, equipment_id: null })).toContain('INVALID_EQUIPMENT_ID');
  });

  it('detects invalid date format and non-existent dates', () => {
    expect(validateOeeRecord({ ...validRecord, date: '2026/10/08' })).toContain('INVALID_DATE');
    expect(validateOeeRecord({ ...validRecord, date: '2026-02-31' })).toContain('INVALID_DATE');
    expect(validateOeeRecord({ ...validRecord, date: 'invalid-date' })).toContain('INVALID_DATE');
  });

  it('detects date in future relative to todayKst', () => {
    const errors = validateOeeRecord({ ...validRecord, date: '2026-10-09' }, '2026-10-08');
    expect(errors).toContain('DATE_IN_FUTURE');
  });

  it('detects invalid planned_minutes', () => {
    expect(validateOeeRecord({ ...validRecord, planned_minutes: 0 })).toContain('INVALID_PLANNED_MINUTES');
    expect(validateOeeRecord({ ...validRecord, planned_minutes: 1441 })).toContain('INVALID_PLANNED_MINUTES');
    expect(validateOeeRecord({ ...validRecord, planned_minutes: 480.5 })).toContain('INVALID_PLANNED_MINUTES');
  });

  it('detects invalid downtime_minutes', () => {
    expect(validateOeeRecord({ ...validRecord, downtime_minutes: -1 })).toContain('INVALID_DOWNTIME_MINUTES');
    expect(validateOeeRecord({ ...validRecord, downtime_minutes: 500, planned_minutes: 480 })).toContain(
      'INVALID_DOWNTIME_MINUTES'
    );
    expect(validateOeeRecord({ ...validRecord, downtime_minutes: 10.5 })).toContain('INVALID_DOWNTIME_MINUTES');
  });

  it('detects invalid ideal_cycle_seconds', () => {
    expect(validateOeeRecord({ ...validRecord, ideal_cycle_seconds: 0 })).toContain('INVALID_IDEAL_CYCLE_SECONDS');
    expect(validateOeeRecord({ ...validRecord, ideal_cycle_seconds: -5 })).toContain('INVALID_IDEAL_CYCLE_SECONDS');
    expect(validateOeeRecord({ ...validRecord, ideal_cycle_seconds: 86401 })).toContain('INVALID_IDEAL_CYCLE_SECONDS');
  });

  it('detects invalid total_pieces', () => {
    expect(validateOeeRecord({ ...validRecord, total_pieces: -1 })).toContain('INVALID_TOTAL_PIECES');
    expect(validateOeeRecord({ ...validRecord, total_pieces: 10.2 })).toContain('INVALID_TOTAL_PIECES');
  });

  it('detects invalid good_pieces', () => {
    expect(validateOeeRecord({ ...validRecord, good_pieces: -1 })).toContain('INVALID_GOOD_PIECES');
    expect(validateOeeRecord({ ...validRecord, good_pieces: 1001, total_pieces: 1000 })).toContain(
      'INVALID_GOOD_PIECES'
    );
    expect(validateOeeRecord({ ...validRecord, good_pieces: 900.5 })).toContain('INVALID_GOOD_PIECES');
  });

  it('sums micro-stop minutes for target equipment and date with KST boundary logic', () => {
    const stops = [
      { equipment_id: 'EQ-01', loss_seconds: 90, occurred_at: '2026-10-07T14:59:59.000Z' }, // 23:59:59 KST -> 2026-10-07
      { equipment_id: 'EQ-01', loss_seconds: 120, occurred_at: '2026-10-07T15:00:00.000Z' }, // 00:00:00 KST -> 2026-10-08
      { equipment_id: 'EQ-01', loss_seconds: 60, occurred_at: '2026-10-08T03:00:00.000Z' }, // 12:00:00 KST -> 2026-10-08
      { equipment_id: 'EQ-02', loss_seconds: 300, occurred_at: '2026-10-08T03:00:00.000Z' }, // Different eq
    ];

    // For 2026-10-07: 90 seconds = 1.5 min -> rounds to 2
    expect(sumMicroStopMinutes(stops, 'EQ-01', '2026-10-07')).toBe(2);

    // For 2026-10-08: 120s + 60s = 180 seconds / 60 = 3 minutes
    expect(sumMicroStopMinutes(stops, 'EQ-01', '2026-10-08')).toBe(3);

    // Different eq for 2026-10-08: 300 seconds / 60 = 5 minutes
    expect(sumMicroStopMinutes(stops, 'EQ-02', '2026-10-08')).toBe(5);
  });

  it('calculates average OEE and handles empty records', () => {
    expect(averageOee([])).toBeNull();

    const worldClass = averageOee([{ oeePercent: 88.0 }, { oeePercent: 92.0 }]);
    expect(worldClass).toEqual({ oeePercent: 90.0, grade: 'WORLD_CLASS', count: 2 });

    const excellent = averageOee([{ oeePercent: 78.5 }, { oeePercent: 76.5 }]);
    expect(excellent).toEqual({ oeePercent: 77.5, grade: 'EXCELLENT', count: 2 });

    const typical = averageOee([{ oeePercent: 65.0 }, { oeePercent: 70.0 }]);
    expect(typical).toEqual({ oeePercent: 67.5, grade: 'TYPICAL', count: 2 });

    const needsImprovement = averageOee([{ oeePercent: 50.0 }, { oeePercent: 55.0 }]);
    expect(needsImprovement).toEqual({ oeePercent: 52.5, grade: 'NEEDS_IMPROVEMENT', count: 2 });
  });
});
