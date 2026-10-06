import { describe, it, expect, vi } from 'vitest';
import { getRefundWindowEnd, judgeUnused, decideRefund } from './refundEligibility';
import * as usageQuery from './usageQuery';

describe('refundEligibility', () => {
  it('calculates refund window correctly', () => {
    // 7일 창 KST 경계 10/06 15:00 → 10/14 23:59:59.999 KST (10/14 14:59:59.999Z)
    const from = new Date('2026-10-06T15:00:00Z'); // KST 10/07 00:00
    const windowEnd = getRefundWindowEnd(from);
    expect(windowEnd.toISOString()).toBe('2026-10-14T14:59:59.999Z');
  });

  describe('judgeUnused', () => {
    it('returns unused if no usage', async () => {
      vi.spyOn(usageQuery, 'loadUsageSince').mockResolvedValueOnce({
        writes: [], downloads: [], aiCalls: 0
      });
      const db: any = {};
      const res = await judgeUnused(db, 'c1', new Date(), 'INITIAL');
      expect(res.unused).toBe(true);
      expect(res.evidence.length).toBe(0);
    });

    it('returns used for FULL download or AI', async () => {
      vi.spyOn(usageQuery, 'loadUsageSince').mockResolvedValueOnce({
        writes: [], downloads: [{ at: new Date(), path: '/export', uid: 'u1' }], aiCalls: 1
      });
      const db: any = {};
      const res = await judgeUnused(db, 'c1', new Date(), 'INITIAL');
      expect(res.unused).toBe(false);
      expect(res.evidence.length).toBe(2);
      expect(res.evidence[0]).toContain('DOWNLOAD');
      expect(res.evidence[1]).toContain('AI_CALLS:1');
    });

    it('ignores extra modules for MID_TERM', async () => {
      vi.spyOn(usageQuery, 'loadUsageSince').mockResolvedValueOnce({
        writes: [
          { at: new Date(), path: '/api/core', uid: 'u1', module: 'core' },
          { at: new Date(), path: '/api/sales', uid: 'u1', module: 'sales' }
        ],
        downloads: [{ at: new Date(), path: '/export', uid: 'u1' }], // Should be ignored for mid term
        aiCalls: 1 // Should be ignored for mid term
      });
      const db: any = {};
      // only added sales
      const res = await judgeUnused(db, 'c1', new Date(), 'MID_TERM', ['sales']);
      expect(res.unused).toBe(false);
      expect(res.evidence.length).toBe(1);
      expect(res.evidence[0]).toContain('WRITE:sales');
    });
  });

  describe('decideRefund', () => {
    const now = new Date('2026-10-10T10:00:00Z');
    const windowEnd = new Date('2026-10-13T14:59:59.999Z');
    const passedWindowEnd = new Date('2026-10-09T14:59:59.999Z');

    it('returns WINDOW_PASSED if outside window', () => {
      expect(decideRefund('CONSUMER', now, passedWindowEnd, true).rule).toBe('WINDOW_PASSED');
      expect(decideRefund('BUSINESS', now, passedWindowEnd, true).rule).toBe('WINDOW_PASSED');
    });

    it('returns CONSUMER_WITHDRAWAL_7D for consumer even if used inside window', () => {
      expect(decideRefund('CONSUMER', now, windowEnd, false).rule).toBe('CONSUMER_WITHDRAWAL_7D');
      expect(decideRefund('CONSUMER', now, windowEnd, true).rule).toBe('CONSUMER_WITHDRAWAL_7D');
    });

    it('returns UNUSED_7D for business if unused inside window', () => {
      expect(decideRefund('BUSINESS', now, windowEnd, true).rule).toBe('UNUSED_7D');
    });

    it('returns USED for business if used inside window', () => {
      expect(decideRefund('BUSINESS', now, windowEnd, false).rule).toBe('USED');
    });
  });
});
