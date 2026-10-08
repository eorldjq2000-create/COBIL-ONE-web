import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const mockTransaction = {
    get: vi.fn(),
    set: vi.fn(),
    update: vi.fn(),
  };

  const mockDb = {
    collection: vi.fn(),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTransaction)),
  };

  return {
    verifyUser: vi.fn(),
    generateDocNumber: vi.fn(),
    checkWritePermission: vi.fn(),
    mockTransaction,
    mockDb,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/trade/quotations/[id]/convert-to-order - Permission Guard', () => {
  const validQuotation = {
    status: 'APPROVED',
    client_name: '테스트고객',
    total_amount: 100000,
    valid_until: '2099-12-31',
    items: [{ item_id: 'i-1', item_name: '품목1', qty: 2, unit_price: 50000, total_amount: 100000 }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generateDocNumber.mockResolvedValue('SO-202610-00001');
    mocks.mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => validQuotation,
    });
    mocks.mockDb.collection.mockImplementation((name: string) => ({
      doc: (id?: string) => ({
        collection: (subName: string) => ({
          doc: (subId?: string) => ({ id: subId || `${subName}-auto-id` }),
        }),
      }),
    }));
  });

  it('1) 미인증 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost/api/trade/quotations/q-1/convert-to-order', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ id: 'q-1' }) });

    expect(res.status).toBe(401);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
    expect(mocks.mockDb.runTransaction).not.toHaveBeenCalled();
  });

  it('2) 사원(canWriteSales 없음) → 403 그리고 runTransaction·set·update 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff-1',
      userData: { company_code: 'COMP-A', role: 'employee' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/trade/quotations/q-1/convert-to-order', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ id: 'q-1' }) });

    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('수주를 만들 권한이 없습니다.');
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('user-staff-1', 'COMP-A', 'canWriteSales', mocks.mockDb);
    expect(mocks.mockDb.runTransaction).not.toHaveBeenCalled();
    expect(mocks.mockTransaction.set).not.toHaveBeenCalled();
    expect(mocks.mockTransaction.update).not.toHaveBeenCalled();
  });

  it('3) canWriteSales 있음 → 기존 경로(200)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff-1',
      userData: { company_code: 'COMP-A', role: 'employee' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost/api/trade/quotations/q-1/convert-to-order', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ id: 'q-1' }) });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mocks.mockDb.runTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.mockTransaction.set).toHaveBeenCalledTimes(1);
    expect(mocks.mockTransaction.update).toHaveBeenCalledTimes(1);
  });

  it('4) admin·master → 권한 조회 없이 통과', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-admin-1',
      userData: { company_code: 'COMP-A', role: 'admin' },
    });

    const reqAdmin = new NextRequest('http://localhost/api/trade/quotations/q-1/convert-to-order', { method: 'POST' });
    const resAdmin = await POST(reqAdmin, { params: Promise.resolve({ id: 'q-1' }) });

    expect(resAdmin.status).toBe(200);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });

    const reqMaster = new NextRequest('http://localhost/api/trade/quotations/q-1/convert-to-order', { method: 'POST' });
    const resMaster = await POST(reqMaster, { params: Promise.resolve({ id: 'q-1' }) });

    expect(resMaster.status).toBe(200);
    expect(mocks.checkWritePermission).not.toHaveBeenCalled();
  });
});
