import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  qmsDenied: vi.fn(),
  sendNotification: vi.fn(),
  certDocs: [] as any[],
  updateDoc: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));
vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: {
    sendNotification: mocks.sendNotification,
  },
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          where: vi.fn(() => ({
            get: vi.fn(async () => ({ docs: mocks.certDocs })),
          })),
        })),
      })),
    })),
  })),
}));

import { POST } from './reminders/route';

describe('/api/qms/certifications/reminders route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-qc-1',
      userData: { uid: 'user-qc-1', role: 'manager', company_code: 'COMP-A' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.qmsDenied.mockResolvedValue(null);
    mocks.sendNotification.mockResolvedValue(undefined);
    mocks.updateDoc.mockResolvedValue(undefined);
  });

  it('scans certifications and triggers notification for D-30 expiry', async () => {
    // baseDate is 2026-11-04, expires is 2026-11-20 -> D-16 (within <= 30)
    mocks.certDocs = [
      {
        id: 'cert-exp-soon',
        ref: { update: mocks.updateDoc },
        data: () => ({
          company_code: 'COMP-A',
          type: 'ISO 9001',
          name: '품질경영시스템',
          body: 'KSA',
          cert_no: 'CERT-001',
          issued: '2023-11-20',
          expires: '2026-11-20',
          surveillance_dates: [],
          status: 'ACTIVE',
        }),
      },
    ];

    const req = new NextRequest('http://localhost/api/qms/certifications/reminders', {
      method: 'POST',
      body: JSON.stringify({ baseDate: '2026-11-04' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.result.remindersSent).toBe(1);
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    expect(mocks.updateDoc).toHaveBeenCalledTimes(1);
  });

  it('does not send duplicate notification if already sent', async () => {
    mocks.certDocs = [
      {
        id: 'cert-already-sent',
        ref: { update: mocks.updateDoc },
        data: () => ({
          company_code: 'COMP-A',
          type: 'ISO 9001',
          name: '품질경영시스템',
          body: 'KSA',
          cert_no: 'CERT-001',
          issued: '2023-11-20',
          expires: '2026-11-20',
          surveillance_dates: [],
          status: 'ACTIVE',
          reminders_sent: {
            EXPIRE_D30: '2026-11-01T00:00:00.000Z',
          },
        }),
      },
    ];

    const req = new NextRequest('http://localhost/api/qms/certifications/reminders', {
      method: 'POST',
      body: JSON.stringify({ baseDate: '2026-11-04' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result.remindersSent).toBe(0);
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });
});
