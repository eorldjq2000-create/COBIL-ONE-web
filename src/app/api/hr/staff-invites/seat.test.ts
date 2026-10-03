import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getPricingConfig: vi.fn(),
  validateSpreadsheetFile: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/billing/seatPolicy.server', () => ({ getPricingConfig: mocks.getPricingConfig }));
vi.mock('@/lib/excelValidation', () => ({
  validateSpreadsheetFile: mocks.validateSpreadsheetFile,
  BATCH_CHUNK_SIZE: 400,
}));
vi.mock('@/lib/excel/exceljsRead', () => ({
  worksheetToJson: vi.fn(() => [{ row: 2, data: { name: 'Hong', rank: '사원' } }]),
}));
vi.mock('exceljs', () => ({
  default: {
    Workbook: class {
      xlsx = { load: vi.fn(async () => {}) };
      worksheets = [{}];
    },
  },
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    increment: vi.fn((n) => ({ increment: n })),
  },
  Timestamp: {
    fromDate: vi.fn((d) => ({ toDate: () => d })),
  },
}));

import { POST as importPost } from './import/route';
import { POST as reissuePost } from './[id]/reissue/route';

describe('Staff Invites Seat Quota and Validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.validateSpreadsheetFile.mockReturnValue(null);
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', company_code: 'COMP-1' },
      status: 200,
    });
    mocks.getPricingConfig.mockResolvedValue({
      seatIncludedSales: 5,
    });
  });

  describe('import route', () => {
    it('defaults moduleAccess to active modules when omitted without 400', async () => {
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((colName) => ({
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', seat_assignment_started_at: '2026-10-03', activeModules: { sales: { status: 'ACTIVE' } } }) })),
            collection: vi.fn(() => ({
              where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [] })) })),
            })),
          })),
          where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [] })) })),
        })),
      });

      const formData = new FormData();
      formData.set('file', new File(['test'], 'test.xlsx'));
      const req = new NextRequest('http://localhost:3000/api/hr/staff-invites/import', {
        method: 'POST',
        body: formData,
      });

      const res = await importPost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.mode).toBe('preview');
      expect(data.seat.moduleAccess).toEqual(['sales']);
      expect(data.seat.max).toBeDefined();
      expect(data.seat.current).toBeDefined();
    });

    it('rejects upload with unsubscribed module with 400 MODULE_NOT_SUBSCRIBED', async () => {
      const companyData = {
        subscriptionStatus: 'ACTIVE',
        activeModules: { sales: { status: 'ACTIVE' } },
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({ exists: true, data: () => companyData })),
          })),
        })),
      });

      const formData = new FormData();
      formData.set('file', new File(['test'], 'test.xlsx'));
      formData.set('moduleAccess', JSON.stringify(['scm']));
      const req = new NextRequest('http://localhost:3000/api/hr/staff-invites/import', {
        method: 'POST',
        body: formData,
      });

      const res = await importPost(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('MODULE_NOT_SUBSCRIBED');
    });
  });

  describe('reissue route', () => {
    it('rejects reissuing expired invite if seat limit is reached (400 SEAT_LIMIT)', async () => {
      const companyData = {
        subscriptionStatus: 'ACTIVE',
        activeModules: { sales: { status: 'ACTIVE' } },
        seat_assignment_started_at: '2026-10-03',
      };
      const inviteData = {
        status: 'EXPIRED',
        module_access: ['sales'],
        expires_at: { toDate: () => new Date(Date.now() - 10000) },
      };

      const updateMock = vi.fn();
      const inviteDocRef = { id: 'inv-1', isInviteDoc: true };
      const companyDocRef = {
        id: 'COMP-1',
        collection: vi.fn(() => ({
          doc: vi.fn(() => inviteDocRef),
          where: vi.fn(() => ({ isPendingQuery: true })),
        })),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((colName) => ({
          doc: vi.fn(() => companyDocRef),
          where: vi.fn(() => ({ isUsersQuery: true })),
        })),
        runTransaction: vi.fn(async (cb) => cb({
          get: vi.fn(async (target: any) => {
            if (target?.isUsersQuery) {
              return {
                docs: [1, 2, 3, 4, 5].map((i) => ({
                  id: `u${i}`,
                  data: () => ({ role: 'staff', moduleAccess: ['sales'], status: 'ACTIVE' }),
                })),
              };
            }
            if (target?.isPendingQuery) {
              return { docs: [] };
            }
            if (target?.isInviteDoc) {
              return { exists: true, data: () => inviteData };
            }
            return { exists: true, data: () => companyData };
          }),
          update: updateMock,
        })),
      });

      const req = new NextRequest('http://localhost:3000/api/hr/staff-invites/inv-1/reissue', {
        method: 'POST',
      });
      const res = await reissuePost(req, { params: Promise.resolve({ id: 'inv-1' }) });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('SEAT_LIMIT');
      expect(updateMock).toHaveBeenCalledTimes(0);
    });
  });
});
