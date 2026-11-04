import { describe, it, expect, vi, beforeEach } from 'vitest';
import { autoApproveOverdueConsumer } from './subscriptionRefundAuto';
import { adminDb } from '@/lib/firebase-admin';
import * as approveModule from './subscriptionRefundApprove';

vi.mock('@/lib/firebase-admin', () => ({ adminDb: { collection: vi.fn() } }));
vi.mock('./subscriptionRefundApprove', () => ({ approveSubscriptionRefund: vi.fn() }));

function assertNoDotKeyOrUndefined(obj: any, path: string = '') {
  if (obj === undefined) throw new Error(`Undefined at ${path}`);
  if (obj && typeof obj === 'object') {
    if (obj.constructor && obj.constructor.name !== 'Object' && obj.constructor.name !== 'Array') return;
    for (const [k, v] of Object.entries(obj)) {
      if (k.includes('.')) throw new Error(`Dot key '${k}' at ${path}`);
      assertNoDotKeyOrUndefined(v, path ? `${path}.${k}` : k);
    }
  }
}

describe('subscriptionRefundAuto', () => {
  let mockDocs: any[] = [];
  let queryFilters: Record<string, any> = {};
  let queryLimit = 0;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDocs = [];
    queryFilters = {};
    queryLimit = 0;

    (adminDb.collection as any).mockImplementation((colName: string) => {
      const queryObj: any = {
        where: vi.fn((field: string, op: string, val: any) => {
          queryFilters[`${field}_${op}`] = val;
          return queryObj;
        }),
        limit: vi.fn((lim: number) => {
          queryLimit = lim;
          return queryObj;
        }),
        get: vi.fn(async () => {
          let filtered = mockDocs;
          if (queryFilters['status_==']) {
            filtered = filtered.filter((d) => d.status === queryFilters['status_==']);
          }
          if (queryFilters['rule_==']) {
            filtered = filtered.filter((d) => d.rule === queryFilters['rule_==']);
          }
          if (queryFilters['requested_at_<=']) {
            filtered = filtered.filter((d) => d.requested_at <= queryFilters['requested_at_<=']);
          }
          if (queryLimit > 0) {
            filtered = filtered.slice(0, queryLimit);
          }
          return {
            empty: filtered.length === 0,
            docs: filtered.map((d) => ({
              id: d.id,
              data: () => d,
            })),
          };
        }),
      };
      return queryObj;
    });
  });

  it('1. Auto-approves consumer requests overdue by >= 24h', async () => {
    const now = new Date('2026-10-06T12:00:00Z');
    const thirtyHoursAgo = new Date(now.getTime() - 30 * 60 * 60 * 1000);

    mockDocs = [
      { id: 'req_overdue_1', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: thirtyHoursAgo },
    ];
    (approveModule.approveSubscriptionRefund as any).mockResolvedValue({ success: true, status: 200 });

    const res = await autoApproveOverdueConsumer(now, 3);
    expect(res.success).toBe(true);
    expect(res.count).toBe(1);
    expect(res.errors).toEqual([]);
    expect(approveModule.approveSubscriptionRefund).toHaveBeenCalledTimes(1);
    expect(approveModule.approveSubscriptionRefund).toHaveBeenCalledWith(
      { email: 'system@cron', uid: 'system' },
      'req_overdue_1'
    );
  });

  it('2. Excludes requests under 24 hours old', async () => {
    const now = new Date('2026-10-06T12:00:00Z');
    const tenHoursAgo = new Date(now.getTime() - 10 * 60 * 60 * 1000);

    mockDocs = [
      { id: 'req_recent', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: tenHoursAgo },
    ];

    const res = await autoApproveOverdueConsumer(now, 3);
    expect(res.success).toBe(true);
    expect(res.count).toBe(0);
    expect(approveModule.approveSubscriptionRefund).toHaveBeenCalledTimes(0);
  });

  it('3. Excludes business rule requests (UNUSED_7D)', async () => {
    const now = new Date('2026-10-06T12:00:00Z');
    const twoDaysAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    mockDocs = [
      { id: 'req_biz', status: 'REQUESTED', rule: 'UNUSED_7D', requested_at: twoDaysAgo },
    ];

    const res = await autoApproveOverdueConsumer(now, 3);
    expect(res.success).toBe(true);
    expect(res.count).toBe(0);
    expect(approveModule.approveSubscriptionRefund).toHaveBeenCalledTimes(0);
  });

  it('4. Limits processing to max 3 items per run', async () => {
    const now = new Date('2026-10-06T12:00:00Z');
    const twoDaysAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    mockDocs = [
      { id: 'r1', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: twoDaysAgo },
      { id: 'r2', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: twoDaysAgo },
      { id: 'r3', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: twoDaysAgo },
      { id: 'r4', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: twoDaysAgo },
      { id: 'r5', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: twoDaysAgo },
    ];
    (approveModule.approveSubscriptionRefund as any).mockResolvedValue({ success: true, status: 200 });

    const res = await autoApproveOverdueConsumer(now, 3);
    expect(res.success).toBe(true);
    expect(res.count).toBe(3);
    expect(approveModule.approveSubscriptionRefund).toHaveBeenCalledTimes(3);
    expect(queryLimit).toBe(3);
  });

  it('5. Collects error messages when individual approve fails without throwing', async () => {
    const now = new Date('2026-10-06T12:00:00Z');
    const twoDaysAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    mockDocs = [
      { id: 'r_fail', status: 'REQUESTED', rule: 'CONSUMER_WITHDRAWAL_7D', requested_at: twoDaysAgo },
    ];
    (approveModule.approveSubscriptionRefund as any).mockResolvedValue({ success: false, error: 'PG_NETWORK_TIMEOUT' });

    const res = await autoApproveOverdueConsumer(now, 3);
    expect(res.success).toBe(true);
    expect(res.count).toBe(0);
    expect(res.errors).toContain('ID r_fail: PG_NETWORK_TIMEOUT');
  });
});
