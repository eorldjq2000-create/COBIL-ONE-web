import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const setMock = vi.fn();
  const txMock = vi.fn(async (cb: (tx: unknown) => unknown) => {
    return cb({
      get: vi.fn(async () => ({ exists: false, data: () => null })),
      set: setMock,
    });
  });
  return {
    verifyTokenWithMfa: vi.fn(),
    checkCompanyModules: vi.fn(),
    setMock,
    txMock,
    mockDb: {
      collection: vi.fn(),
      runTransaction: txMock,
    },
    mockEntryDoc: { id: 'entry_test_456', set: setMock },
  };
});

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: mocks.checkCompanyModules,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.mockDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'test-timestamp') },
}));

vi.mock('@/lib/finance/postingMode', () => ({
  getPostingMode: vi.fn(async () => 'DRAFT_ONLY'),
  resolveEntryStatus: vi.fn(() => 'DRAFT'),
}));

import { GET, POST } from './route';

describe('HR Severance Provision Subscription Module Gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mockDb.runTransaction = mocks.txMock;
    mocks.mockDb.collection.mockImplementation((c: string) => {
      if (c === 'Users') {
        return {
          where: vi.fn(() => ({
            get: vi.fn(async () => ({
              size: 1,
              docs: [
                {
                  id: 'staff_1',
                  data: () => ({
                    name: '홍길동',
                    department: '개발팀',
                    join_date: '2023-01-01',
                    base_salary: 3000000,
                  }),
                },
              ],
            })),
          })),
        };
      }
      if (c === 'Companies') {
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((sub: string) => {
              if (sub === 'JournalEntries') {
                return { doc: vi.fn(() => mocks.mockEntryDoc) };
              }
              if (sub === 'System_Idempotency_Logs') {
                return {
                  doc: vi.fn((id: string) => ({
                    id,
                    get: vi.fn(async () => ({ exists: false, data: () => null })),
                    set: mocks.setMock,
                  })),
                };
              }
              return {};
            }),
          })),
        };
      }
      return {};
    });
  });

  it('GET 403 MODULE_NOT_SUBSCRIBED when company has no hr module', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      userData: { company_code: 'COMP_NO_HR', role: 'master', rank: '대표' },
    });
    mocks.checkCompanyModules.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision');
    const res = await GET(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('MODULE_NOT_SUBSCRIBED');
  });

  it('POST 403 MODULE_NOT_SUBSCRIBED and 0 writes when company has no hr module', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user_no_hr',
      userData: { company_code: 'COMP_NO_HR', role: 'master', rank: '대표' },
    });
    mocks.checkCompanyModules.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-no-hr-module-01' },
      body: JSON.stringify({ provision_amount: 10000000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('MODULE_NOT_SUBSCRIBED');
    expect(mocks.txMock).not.toHaveBeenCalled();
    expect(mocks.setMock).not.toHaveBeenCalled();
  });

  it('GET 200 when company is subscribed to hr module', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      userData: { company_code: 'COMP_HR', role: 'master', rank: '대표' },
    });
    mocks.checkCompanyModules.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.total_staff_count).toBe(1);
    expect(body.eligible_staff_count).toBe(1);
  });

  it('POST 200 and performs entry write when company is subscribed to hr module', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user_hr_ok',
      userData: { company_code: 'COMP_HR', role: 'master', rank: '대표' },
    });
    mocks.checkCompanyModules.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-hr-ok-module-01' },
      body: JSON.stringify({ provision_amount: 5000000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.journal_entry_id).toBe('entry_test_456');
    expect(mocks.txMock).toHaveBeenCalledTimes(1);
    expect(mocks.setMock).toHaveBeenCalledTimes(2);
  });
});
