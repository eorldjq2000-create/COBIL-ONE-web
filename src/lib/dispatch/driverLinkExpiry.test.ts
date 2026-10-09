import { describe, it, expect } from 'vitest';
import {
  linkExpiresAt,
  linkAccessScope,
  nextLinkStateAfterAllDone,
  StopForExpiryCheck,
} from './driverLinkExpiry';
import { DRIVER_REVERT_WINDOW_MS } from './dispatchPolicy';

describe('driverLinkExpiry', () => {
  describe('linkExpiresAt', () => {
    it('배송일 2026-10-09 → 2026-10-10T14:59:59.999Z', () => {
      const exp = linkExpiresAt('2026-10-09');
      expect(new Date(exp).toISOString()).toBe('2026-10-10T14:59:59.999Z');
    });

    it('월말 배송일 2026-10-31 → 2026-11-01T14:59:59.999Z (11-01 끝)', () => {
      const exp = linkExpiresAt('2026-10-31');
      expect(new Date(exp).toISOString()).toBe('2026-11-01T14:59:59.999Z');
    });

    it('연말 배송일 2026-12-31 → 2027-01-01T14:59:59.999Z (다음 해 1-1 끝)', () => {
      const exp = linkExpiresAt('2026-12-31');
      expect(new Date(exp).toISOString()).toBe('2027-01-01T14:59:59.999Z');
    });
  });

  describe('linkAccessScope', () => {
    const baseExpiry = Date.parse('2026-10-10T14:59:59.999Z');

    it('ACTIVE + 만료 전 → FULL, 만료 지남(1ms 후) → NONE', () => {
      expect(linkAccessScope({ state: 'ACTIVE', expires_at: baseExpiry }, baseExpiry - 1)).toBe('FULL');
      expect(linkAccessScope({ state: 'ACTIVE', expires_at: baseExpiry }, baseExpiry)).toBe('NONE');
      expect(linkAccessScope({ state: 'ACTIVE', expires_at: baseExpiry }, baseExpiry + 1)).toBe('NONE');
    });

    it('UNDO_ONLY + undo_until 1ms 전 → UNDO_ONLY, 1ms 후 → NONE', () => {
      const undoUntil = baseExpiry - 10000;
      expect(linkAccessScope(
        { state: 'UNDO_ONLY', expires_at: baseExpiry, undo_until: undoUntil },
        undoUntil - 1
      )).toBe('UNDO_ONLY');
      expect(linkAccessScope(
        { state: 'UNDO_ONLY', expires_at: baseExpiry, undo_until: undoUntil },
        undoUntil
      )).toBe('UNDO_ONLY');
      expect(linkAccessScope(
        { state: 'UNDO_ONLY', expires_at: baseExpiry, undo_until: undoUntil },
        undoUntil + 1
      )).toBe('NONE');
    });

    it('REWORK_ONLY + 만료 전 → REWORK_ONLY, expires_at 지남 → NONE', () => {
      expect(linkAccessScope({ state: 'REWORK_ONLY', expires_at: baseExpiry }, baseExpiry - 1)).toBe('REWORK_ONLY');
      expect(linkAccessScope({ state: 'REWORK_ONLY', expires_at: baseExpiry }, baseExpiry + 1)).toBe('NONE');
    });

    it('REVOKED, LOCKED, EXPIRED → 항상 NONE', () => {
      expect(linkAccessScope({ state: 'REVOKED', expires_at: baseExpiry }, baseExpiry - 10000)).toBe('NONE');
      expect(linkAccessScope({ state: 'LOCKED', expires_at: baseExpiry }, baseExpiry - 10000)).toBe('NONE');
      expect(linkAccessScope({ state: 'EXPIRED', expires_at: baseExpiry }, baseExpiry - 10000)).toBe('NONE');
    });
  });

  describe('nextLinkStateAfterAllDone', () => {
    const linkId = 'link_12345';
    const nowMs = 1_000_000_000_000;

    it('되돌릴 정차 0건(전부 driver_revert_used 또는 창 지남 또는 다른 링크 완료) → REVOKED', () => {
      const stops: StopForExpiryCheck[] = [
        {
          status: 'DONE',
          completed_link_id: linkId,
          first_done_at: nowMs - 1000,
          driver_revert_used: true, // 이미 되돌림 씀
        },
        {
          status: 'DONE',
          completed_link_id: linkId,
          first_done_at: nowMs - DRIVER_REVERT_WINDOW_MS - 1, // 30분 초과
          driver_revert_used: false,
        },
        {
          status: 'DONE',
          completed_link_id: 'other_link', // 다른 링크 완료
          first_done_at: nowMs - 1000,
          driver_revert_used: false,
        },
        {
          status: 'FAILED',
          first_done_at: null,
        },
      ];

      expect(nextLinkStateAfterAllDone(stops, linkId, nowMs)).toEqual({ state: 'REVOKED' });
    });

    it('2건 가능 → UNDO_ONLY, undo_until = 둘 중 늦은 first_done_at + 30분', () => {
      const t1 = nowMs - 10 * 60 * 1000; // 10분 전
      const t2 = nowMs - 5 * 60 * 1000; // 5분 전 (더 늦음)

      const stops: StopForExpiryCheck[] = [
        {
          status: 'DONE',
          completed_link_id: linkId,
          first_done_at: t1,
          driver_revert_used: false,
        },
        {
          status: 'DONE',
          completed_link_id: linkId,
          first_done_at: t2,
          driver_revert_used: false,
        },
      ];

      const res = nextLinkStateAfterAllDone(stops, linkId, nowMs);
      expect(res).toEqual({
        state: 'UNDO_ONLY',
        undo_until: t2 + DRIVER_REVERT_WINDOW_MS,
      });
    });

    it('재완료 정차의 first_done_at 이 오래됐으면 창 연장 없음', () => {
      // first_done_at은 35분 전 (창 지남), done_at은 1분 전(재완료)
      const oldFirstDoneAt = nowMs - 35 * 60 * 1000;
      const recentDoneAt = nowMs - 1 * 60 * 1000;

      const stops: StopForExpiryCheck[] = [
        {
          status: 'DONE',
          completed_link_id: linkId,
          first_done_at: oldFirstDoneAt,
          done_at: recentDoneAt,
          driver_revert_used: false,
        },
      ];

      expect(nextLinkStateAfterAllDone(stops, linkId, nowMs)).toEqual({ state: 'REVOKED' });
    });
  });
});
