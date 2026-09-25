import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockSet = vi.fn().mockResolvedValue(undefined);
const mockAdminDb = {
  collection: vi.fn(() => ({
    doc: vi.fn(() => ({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ id: 'tx_123', set: mockSet })),
      })),
    })),
  })),
};

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import { POST } from './route';

const post = (body: Record<string, unknown>) =>
  POST(new NextRequest('http://localhost/api/finance/budget', { method: 'POST', body: JSON.stringify(body) }));

describe('POST /api/finance/budget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSet.mockClear();
    mocks.getAdminDb.mockReturnValue(mockAdminDb);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'finance_mgr',
      userData: { company_code: 'COMPANY_A' },
    });
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await post({ type: 'EXPENSE', amount: 50000 });
    expect(res.status).toBe(401);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it.each(['ALLOCATION', 'EXPENSE'])(
    'rejects %s creation when user lacks canWriteFinance permission with 403 and 0 writes',
    async (type) => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'staff_1',
        userData: { company_code: 'COMPANY_A' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);

      const res = await post({
        type,
        department: 'Operations',
        year: '2026',
        amount: 50000,
        reason: 'Office Supplies',
      });

      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.error).toContain('Permission denied');
      expect(mockSet).not.toHaveBeenCalled();
    }
  );

  it('allows ALLOCATION when user has canWriteFinance permission with 200 and saves budget', async () => {
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await post({
      type: 'ALLOCATION',
      department: 'Operations',
      year: '2026',
      amount: 50000,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        department: 'Operations',
        year: '2026',
        total_allocated: 50000,
        spent: 0,
        created_by: 'finance_mgr',
      })
    );
  });

  it('allows EXPENSE creation when user has canWriteFinance permission with 200 and saves transaction', async () => {
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await post({
      type: 'EXPENSE',
      department: 'Operations',
      year: '2026',
      amount: 50000,
      reason: 'Office Supplies',
    });

    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        department: 'Operations',
        year: '2026',
        amount: 50000,
        reason: 'Office Supplies',
        created_by: 'finance_mgr',
      })
    );
  });

  it.each([
    ['zero', 0],
    ['negative', -50000],
    ['decimal', 50000.5],
  ])('rejects %s amount with 400 and 0 writes', async (_, amount) => {
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await post({
      type: 'ALLOCATION',
      department: 'Operations',
      year: '2026',
      amount,
    });

    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it.each([
    ['empty department', ''],
    ['whitespace department', '   '],
    ['too long department', 'A'.repeat(51)],
  ])('rejects %s with 400 and 0 writes', async (_, department) => {
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await post({
      type: 'ALLOCATION',
      department,
      year: '2026',
      amount: 50000,
    });

    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it.each([
    ['short year', '26'],
    ['non-numeric year', 'abcd'],
    ['5-digit year', '20261'],
  ])('rejects %s with 400 and 0 writes', async (_, year) => {
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await post({
      type: 'ALLOCATION',
      department: 'Operations',
      year,
      amount: 50000,
    });

    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('rejects invalid type with 400 and 0 writes', async () => {
    const res = await post({
      type: 'UNKNOWN',
      department: 'Operations',
      year: '2026',
      amount: 50000,
    });

    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });
});
