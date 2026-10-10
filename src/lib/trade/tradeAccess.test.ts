import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

import {
  resolveTradeAccess,
  canWriteType,
  canReadType,
  canSeeLcFields,
  isTradeOpen,
} from './tradeAccess';
import { createMockFirestore } from '@/services/tokens/tokenTestFirestore';

describe('tradeAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('master / admin yields full access with 0 permission checks', async () => {
    const db = {};
    for (const role of ['master', 'admin']) {
      const access = await resolveTradeAccess(db, {
        uid: 'u-1',
        userData: { role, company_code: 'COMP01' },
      });
      expect(access).toEqual({ sw: true, w: true, v: true });
      expect(mocks.checkWritePermission).not.toHaveBeenCalled();
      expect(mocks.checkViewPermission).not.toHaveBeenCalled();
    }
  });

  it('viewer yields zero access with 0 permission checks', async () => {
    const db = {};
    const access = await resolveTradeAccess(db, {
      uid: 'u-v',
      userData: { role: 'viewer', company_code: 'COMP01' },
    });
    expect(access).toEqual({ sw: false, w: false, v: false });
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
    expect(mocks.checkViewPermission).not.toHaveBeenCalled();
  });

  it('warehouse-only user has w access only', async () => {
    const db = {};
    mocks.checkWritePermission.mockImplementation(async (_uid, _cc, perm) => perm === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);

    const access = await resolveTradeAccess(db, {
      uid: 'u-w',
      userData: { role: 'staff', company_code: 'COMP01' },
    });
    expect(access).toEqual({ sw: false, w: true, v: false });
    expect(canWriteType(access, 'BL')).toBe(true);
    expect(canWriteType(access, 'PACKING')).toBe(true);
    expect(canWriteType(access, 'INVOICE')).toBe(false);
    expect(canWriteType(access, 'AUTO')).toBe(false);

    expect(canReadType(access, 'BL')).toBe(true);
    expect(canReadType(access, 'PACKING')).toBe(true);
    expect(canReadType(access, 'INVOICE')).toBe(false);
    expect(canReadType(access, 'AUTO')).toBe(false);
    expect(canSeeLcFields(access)).toBe(false);
  });

  it('sales-write user has sw, w, and v access', async () => {
    const db = {};
    mocks.checkWritePermission.mockImplementation(async (_uid, _cc, perm) => perm === 'canWriteSales');
    mocks.checkViewPermission.mockResolvedValue(false);

    const access = await resolveTradeAccess(db, {
      uid: 'u-sw',
      userData: { role: 'staff', company_code: 'COMP01' },
    });
    expect(access).toEqual({ sw: true, w: true, v: true });
    expect(canWriteType(access, 'BL')).toBe(true);
    expect(canWriteType(access, 'INVOICE')).toBe(true);
    expect(canReadType(access, 'INVOICE')).toBe(true);
    expect(canSeeLcFields(access)).toBe(true);
  });

  it('sales-view-only user has v access and no write access', async () => {
    const db = {};
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);

    const access = await resolveTradeAccess(db, {
      uid: 'u-vonly',
      userData: { role: 'staff', company_code: 'COMP01' },
    });
    expect(access).toEqual({ sw: false, w: false, v: true });
    expect(canWriteType(access, 'BL')).toBe(false);
    expect(canWriteType(access, 'INVOICE')).toBe(false);
    expect(canReadType(access, 'BL')).toBe(true);
    expect(canReadType(access, 'INVOICE')).toBe(true);
    expect(canSeeLcFields(access)).toBe(true);
  });

  it('isTradeOpen handles global flag, company pilot, and default off', async () => {
    const db = createMockFirestore();
    const cc = 'COMP_OPEN_TEST';

    // 1. None exist -> false
    expect(await isTradeOpen(db, cc)).toBe(false);

    // 2. Global flag true -> true
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    expect(await isTradeOpen(db, cc)).toBe(true);

    // 3. Global false, Company pilot true -> true
    db._setDoc('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    db._setDoc(`Companies/${cc}/Settings/FeatureFlags`, { tradeDocPilot: true });
    expect(await isTradeOpen(db, cc)).toBe(true);

    // 4. Both false -> false
    db._setDoc(`Companies/${cc}/Settings/FeatureFlags`, { tradeDocPilot: false });
    expect(await isTradeOpen(db, cc)).toBe(false);
  });
});
