import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';

let mockIsAuthorized = true;
const mockSendNotification = vi.fn();
const mockUpdate = vi.fn();
let mockDocs: any[] = [];

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: vi.fn(() => mockIsAuthorized),
}));

vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: {
    sendNotification: (...args: any[]) => mockSendNotification(...args),
  },
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => {
      if (col === 'PrivacyRequests') {
        return {
          where: () => ({
            get: async () => ({ docs: mockDocs }),
          }),
        };
      }
      if (col === 'CronRuns') {
        return {
          doc: () => ({
            collection: () => ({
              doc: () => ({
                id: 'cron_run_id',
                set: vi.fn(),
                delete: vi.fn(),
              }),
            }),
            get: async () => ({ exists: false }),
            set: vi.fn(),
          }),
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  }),
}));

describe('Privacy Request Deadlines Cron', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthorized = true;
    mockDocs = [];
  });

  it('rejects unauthorized requests with 401 without running DB scan', async () => {
    mockIsAuthorized = false;
    const req = new Request('http://localhost/api/cron/privacy-request-deadlines');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mockSendNotification).not.toHaveBeenCalled();
  });

  it('scans active requests and sends D-3, D-1, and overdue notifications', async () => {
    const now = new Date();
    // Helper to format deadline date relative to now in KST
    const kstOffset = 9 * 60 * 60 * 1000;
    const nowKst = new Date(now.getTime() + kstOffset);

    // D-3: deadline in 3 KST days
    const d3Date = new Date(Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate() + 3, 23, 59, 59, 999) - kstOffset);
    // D-1: deadline in 1 KST day
    const d1Date = new Date(Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate() + 1, 23, 59, 59, 999) - kstOffset);
    // Overdue: deadline 1 day ago
    const overdueDate = new Date(Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate() - 1, 23, 59, 59, 999) - kstOffset);

    mockDocs = [
      {
        id: 'req_d3',
        data: () => ({
          company_code: 'COMP_A',
          type: 'ACCESS',
          subject_ref: '홍** (hash:123)',
          due_at: d3Date.toISOString(),
          deadline_alert_sent: {},
        }),
        ref: { update: mockUpdate },
      },
      {
        id: 'req_d1',
        data: () => ({
          company_code: 'COMP_B',
          type: 'DELETION',
          subject_ref: '김** (hash:456)',
          due_at: d1Date.toISOString(),
          deadline_alert_sent: {},
        }),
        ref: { update: mockUpdate },
      },
      {
        id: 'req_overdue',
        data: () => ({
          company_code: 'COMP_C',
          type: 'CORRECTION',
          subject_ref: '이** (hash:789)',
          due_at: overdueDate.toISOString(),
          deadline_alert_sent: {},
        }),
        ref: { update: mockUpdate },
      },
    ];

    const req = new Request('http://localhost/api/cron/privacy-request-deadlines', {
      headers: { authorization: 'Bearer test-secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.processed).toBe(3);
    expect(body.alerts_sent).toBe(3);
    expect(mockSendNotification).toHaveBeenCalledTimes(3);
    expect(mockUpdate).toHaveBeenCalledTimes(3);
  });

  it('skips alerts that have already been sent', async () => {
    const now = new Date();
    const kstOffset = 9 * 60 * 60 * 1000;
    const nowKst = new Date(now.getTime() + kstOffset);
    const d3Date = new Date(Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate() + 3, 23, 59, 59, 999) - kstOffset);

    mockDocs = [
      {
        id: 'req_d3_already_sent',
        data: () => ({
          company_code: 'COMP_A',
          type: 'ACCESS',
          subject_ref: '홍** (hash:123)',
          due_at: d3Date.toISOString(),
          deadline_alert_sent: { d3: true },
        }),
        ref: { update: mockUpdate },
      },
    ];

    const req = new Request('http://localhost/api/cron/privacy-request-deadlines', {
      headers: { authorization: 'Bearer test-secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.alerts_sent).toBe(0);
    expect(mockSendNotification).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
