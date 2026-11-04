import { describe, it, expect } from 'vitest';
import {
  canTransition,
  validateHistoryAppendOnly,
  calculateDueAtKST,
  calculateDueAtIsoKST,
  getRemainingDaysKST,
  maskSubjectName,
  hashContact,
  buildSubjectRef,
  containsRawPii,
  validateSubjectRef,
  PrivacyHistoryItem,
} from './index';

describe('Privacy State Machine', () => {
  it('allows valid transitions from RECEIVED', () => {
    expect(canTransition('RECEIVED', 'FORWARDED')).toBe(true);
    expect(canTransition('RECEIVED', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('RECEIVED', 'REJECTED')).toBe(true);
    expect(canTransition('RECEIVED', 'DONE')).toBe(false);
  });

  it('allows valid transitions from FORWARDED and IN_PROGRESS', () => {
    expect(canTransition('FORWARDED', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('FORWARDED', 'DONE')).toBe(true);
    expect(canTransition('FORWARDED', 'REJECTED')).toBe(true);

    expect(canTransition('IN_PROGRESS', 'DONE')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'REJECTED')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'FORWARDED')).toBe(false);
  });

  it('prevents any transitions from terminal states DONE and REJECTED', () => {
    expect(canTransition('DONE', 'RECEIVED')).toBe(false);
    expect(canTransition('DONE', 'IN_PROGRESS')).toBe(false);
    expect(canTransition('REJECTED', 'RECEIVED')).toBe(false);
    expect(canTransition('REJECTED', 'DONE')).toBe(false);
  });
});

describe('Privacy History Append-Only Validation', () => {
  const initialHistory: PrivacyHistoryItem[] = [
    { at: '2026-11-04T10:00:00.000Z', by: 'user@cobil.kr', action: 'RECEIVED', note: 'Initial' },
  ];

  it('accepts valid appended item without mutating past entries', () => {
    const updatedHistory: PrivacyHistoryItem[] = [
      ...initialHistory,
      { at: '2026-11-05T10:00:00.000Z', by: 'admin@cobil.kr', action: 'IN_PROGRESS', note: 'Reviewing' },
    ];
    const res = validateHistoryAppendOnly(initialHistory, updatedHistory);
    expect(res.valid).toBe(true);
  });

  it('rejects when history shrinks', () => {
    const res = validateHistoryAppendOnly(initialHistory, []);
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('HISTORY_SHRUNK');
  });

  it('rejects when existing past history is mutated', () => {
    const mutatedHistory: PrivacyHistoryItem[] = [
      { at: '2026-11-04T10:00:00.000Z', by: 'user@cobil.kr', action: 'RECEIVED', note: 'TAMPERED NOTE' },
    ];
    const res = validateHistoryAppendOnly(initialHistory, mutatedHistory);
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('PAST_HISTORY_MUTATED');
  });
});

describe('Privacy Deadline Helpers (KST 10 Calendar Days)', () => {
  it('calculates due_at as 10 calendar days in KST at 23:59:59.999 KST', () => {
    // 2026-11-04 10:00:00 KST = 2026-11-04 01:00:00Z
    const received = new Date('2026-11-04T01:00:00.000Z');
    const dueAt = calculateDueAtKST(received);

    // KST date is 2026-11-04 + 10 days = 2026-11-14 23:59:59.999 KST
    // 23:59:59.999 KST = 14:59:59.999 UTC
    expect(dueAt.toISOString()).toBe('2026-11-14T14:59:59.999Z');
    expect(calculateDueAtIsoKST(received)).toBe('2026-11-14T14:59:59.999Z');
  });

  it('handles month rollover correctly', () => {
    // 2026-10-25 15:00:00 KST = 2026-10-25 06:00:00Z
    const received = new Date('2026-10-25T06:00:00.000Z');
    const dueAt = calculateDueAtKST(received);
    // 10-25 + 10 days = 11-04 23:59:59.999 KST (14:59:59.999Z)
    expect(dueAt.toISOString()).toBe('2026-11-04T14:59:59.999Z');
  });

  it('calculates remaining days accurately in KST', () => {
    const dueAtIso = '2026-11-14T14:59:59.999Z'; // 2026-11-14 KST

    // On 2026-11-11 KST -> D-3 (3 days)
    expect(getRemainingDaysKST(dueAtIso, '2026-11-11T05:00:00.000Z')).toBe(3);

    // On 2026-11-13 KST -> D-1 (1 day)
    expect(getRemainingDaysKST(dueAtIso, '2026-11-13T05:00:00.000Z')).toBe(1);

    // On 2026-11-14 KST -> D-Day (0 days)
    expect(getRemainingDaysKST(dueAtIso, '2026-11-14T05:00:00.000Z')).toBe(0);

    // On 2026-11-15 KST -> Overdue (-1 days)
    expect(getRemainingDaysKST(dueAtIso, '2026-11-15T05:00:00.000Z')).toBe(-1);
  });
});

describe('Privacy PII Minimization & Checks', () => {
  it('masks subject names to first character only', () => {
    expect(maskSubjectName('홍길동')).toBe('홍**');
    expect(maskSubjectName('이산')).toBe('이*');
    expect(maskSubjectName('Alexander')).toBe('A****');
    expect(maskSubjectName('A')).toBe('A');
  });

  it('hashes contact without exposing raw info', () => {
    const hash1 = hashContact('010-1234-5678');
    const hash2 = hashContact('01012345678');
    expect(hash1).toBe(hash2);
    expect(hash1).not.toContain('1234');
    expect(hash1).toHaveLength(64);
  });

  it('builds subject_ref with masked name and hash prefix', () => {
    const ref = buildSubjectRef('홍길동', '010-9876-5432');
    expect(ref).toContain('홍**');
    expect(ref).toContain('(hash:');
    expect(ref).not.toContain('9876');
    expect(validateSubjectRef(ref)).toBe(true);
  });

  it('detects raw personal information (emails, phone numbers, RRNs)', () => {
    expect(containsRawPii('hong@example.com')).toBe(true);
    expect(containsRawPii('010-1234-5678')).toBe(true);
    expect(containsRawPii('01012345678')).toBe(true);
    expect(containsRawPii('900101-1234567')).toBe(true);
    expect(containsRawPii('홍** (hash:abcd1234ef)')).toBe(false);
  });
});
