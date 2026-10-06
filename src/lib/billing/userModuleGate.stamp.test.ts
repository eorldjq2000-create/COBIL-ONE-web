import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkApiModuleAccess } from './userModuleGate';
import * as usageStamp from './usageStamp';

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  modulesForApiPath: (path: string) => {
    if (path === '/api/core') return ['core'];
    if (path === '/api/export') return ['core'];
    if (path === '/api/sales') return ['sales'];
    return null;
  }
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => ({
          exists: true,
          data: () => ({
            subscriptionStatus: 'ACTIVE',
            activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } }
          })
        }))
      }))
    }))
  }))
}));

vi.mock('@/lib/subscription/trialRule', () => ({
  isModuleAllowed: vi.fn(() => true)
}));

vi.mock('./seatPolicy', () => ({
  getSeatModules: vi.fn(() => ['core', 'sales']),
  getEffectiveAccess: vi.fn(() => ['core', 'sales'])
}));

describe('userModuleGate stamp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('queues stamp for POST', async () => {
    const spy = vi.spyOn(usageStamp, 'queueUsageStamp').mockImplementation(() => {});
    await checkApiModuleAccess({
      company_code: 'c1', path: '/api/core', userData: { role: 'user' }, method: 'POST', uid: 'u1'
    });
    expect(spy).toHaveBeenCalledWith('c1', 'u1', 'core', 'WRITE', '/api/core');
  });

  it('queues download stamp for /api/export GET', async () => {
    const spy = vi.spyOn(usageStamp, 'queueUsageStamp').mockImplementation(() => {});
    await checkApiModuleAccess({
      company_code: 'c1', path: '/api/export', userData: { role: 'user' }, method: 'GET', uid: 'u1'
    });
    expect(spy).toHaveBeenCalledWith('c1', 'u1', 'core', 'DOWNLOAD', '/api/export');
  });

  it('does not queue stamp for GET', async () => {
    const spy = vi.spyOn(usageStamp, 'queueUsageStamp').mockImplementation(() => {});
    await checkApiModuleAccess({
      company_code: 'c1', path: '/api/core', userData: { role: 'user' }, method: 'GET', uid: 'u1'
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not queue stamp if rejected or EXEMPT', async () => {
    const spy = vi.spyOn(usageStamp, 'queueUsageStamp').mockImplementation(() => {});
    await checkApiModuleAccess({
      company_code: 'c1', path: '/api/unknown', userData: { role: 'user' }, method: 'POST', uid: 'u1'
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not queue stamp for master', async () => {
    const spy = vi.spyOn(usageStamp, 'queueUsageStamp').mockImplementation(() => {});
    await checkApiModuleAccess({
      company_code: 'c1', path: '/api/settings', userData: { role: 'master' }, method: 'POST', uid: 'u1'
    });
    expect(spy).not.toHaveBeenCalled();
  });
});
