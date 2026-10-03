import { describe, it, expect, vi, beforeEach } from 'vitest';

let mockCompanyDoc: Record<string, unknown> | null = null;

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((docId: string) => ({
        get: vi.fn(async () => {
          if (colName === 'Companies' && mockCompanyDoc) {
            return { exists: true, data: () => mockCompanyDoc };
          }
          return { exists: false, data: () => ({}) };
        }),
      })),
    })),
  })),
}));

import { checkApiModuleAccess } from './billing/userModuleGate';

describe('userModuleGate & checkApiModuleAccess', () => {
  const activeCompany = {
    subscriptionStatus: 'ACTIVE',
    seat_assignment_started_at: '2026-10-03',
    activeModules: {
      sales: { status: 'ACTIVE' },
      finance: { status: 'ACTIVE' },
    },
  };

  beforeEach(() => {
    mockCompanyDoc = activeCompany;
  });

  it('allows platform admin unconditionally', async () => {
    const res = await checkApiModuleAccess({
      path: '/api/sales/orders',
      userData: { role: 'admin' },
      company_code: 'COMP-1',
    });
    expect(res.ok).toBe(true);
  });

  it('rejects with MODULE_NOT_SUBSCRIBED if company lacks module', async () => {
    const res = await checkApiModuleAccess({
      path: '/api/production/work-orders',
      userData: { role: 'staff', moduleAccess: ['production'] },
      company_code: 'COMP-1',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('MODULE_NOT_SUBSCRIBED');
    expect(res.status).toBe(403);
  });

  it('rejects with MODULE_NOT_ASSIGNED if staff lacks moduleAccess', async () => {
    const res = await checkApiModuleAccess({
      path: '/api/sales/orders',
      userData: { role: 'staff', moduleAccess: ['finance'] },
      company_code: 'COMP-1',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('MODULE_NOT_ASSIGNED');
    expect(res.status).toBe(403);
  });

  it('rejects master accessing business module without moduleAccess', async () => {
    const res = await checkApiModuleAccess({
      path: '/api/sales/orders',
      userData: { role: 'master', moduleAccess: [] },
      company_code: 'COMP-1',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('MODULE_NOT_ASSIGNED');
    expect(res.status).toBe(403);
  });

  it('allows master accessing exempt administrative routes even without moduleAccess', async () => {
    const res = await checkApiModuleAccess({
      path: '/api/companies/staff-modules',
      userData: { role: 'master', moduleAccess: [] },
      company_code: 'COMP-1',
    });
    expect(res.ok).toBe(true);
  });

  it('allows master accessing /api/company and /api/payment routes without moduleAccess', async () => {
    const c1 = await checkApiModuleAccess({
      path: '/api/company/seat-status',
      userData: { role: 'master', moduleAccess: [] },
      company_code: 'COMP-1',
    });
    expect(c1.ok).toBe(true);

    const c2 = await checkApiModuleAccess({
      path: '/api/portone/webhook',
      userData: { role: 'master', moduleAccess: [] },
      company_code: 'COMP-1',
    });
    expect(c2.ok).toBe(true);

    const c3 = await checkApiModuleAccess({
      path: '/api/hr/staff-invites/import',
      userData: { role: 'master', moduleAccess: [] },
      company_code: 'COMP-1',
    });
    expect(c3.ok).toBe(true);
  });

  it('compatibility mode: allows existing staff before cutoff in legacy company', async () => {
    mockCompanyDoc = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    const oldStaff = {
      role: 'staff',
    };
    const res = await checkApiModuleAccess({
      path: '/api/sales/orders',
      userData: oldStaff,
      company_code: 'COMP-1',
    });
    expect(res.ok).toBe(true);
  });

  it('compatibility mode: denies new staff created after cutoff without moduleAccess in legacy company', async () => {
    mockCompanyDoc = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    const newStaff = {
      role: 'staff',
      moduleAccess: [],
    };
    const res = await checkApiModuleAccess({
      path: '/api/sales/orders',
      userData: newStaff,
      company_code: 'COMP-1',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('MODULE_NOT_ASSIGNED');
  });
});
