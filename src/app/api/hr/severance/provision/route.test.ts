import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  mockDb: {
    collection: vi.fn(),
  },
  mockCompanyDoc: {
    collection: vi.fn(),
  },
  mockEntryDoc: {
    id: 'entry_sev_123',
    set: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.mockDb,
}));

import { POST } from './route';

describe('POST /api/hr/severance/provision', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.mockDb.collection.mockImplementation((collName: string) => {
      if (collName === 'Companies') {
        return {
          doc: vi.fn(() => mocks.mockCompanyDoc),
        };
      }
      return {};
    });

    mocks.mockCompanyDoc.collection.mockImplementation((collName: string) => {
      if (collName === 'JournalEntries') {
        return {
          doc: vi.fn(() => mocks.mockEntryDoc),
        };
      }
      return {};
    });
  });

  it('전표 lines 차변 806 / 대변 295 차대 일치 및 source SEVERANCE_PROVISION', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user_master',
      userData: {
        company_code: 'COMP_001',
        role: 'master',
        rank: '대표',
      },
    });

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      body: JSON.stringify({
        provision_amount: 15000000,
        description: '2026년 기말 퇴직급여충당부채 설정',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.journal_entry_id).toBe('entry_sev_123');
    expect(body.provision_amount).toBe(15000000);

    expect(mocks.mockEntryDoc.set).toHaveBeenCalledTimes(1);
    const savedData = mocks.mockEntryDoc.set.mock.calls[0][0];

    expect(savedData.type).toBe('MANUAL');
    expect(savedData.status).toBe('DRAFT');
    expect(savedData.source).toBe('SEVERANCE_PROVISION');
    expect(savedData.total_amount).toBe(15000000);

    // 차변 806, 대변 295 차대 일치
    expect(savedData.lines).toHaveLength(2);
    const debitLine = savedData.lines.find((l: any) => l.account_code === '806');
    const creditLine = savedData.lines.find((l: any) => l.account_code === '295');

    expect(debitLine).toBeDefined();
    expect(debitLine.account_name).toBe('퇴직급여');
    expect(debitLine.debit).toBe(15000000);
    expect(debitLine.credit).toBe(0);

    expect(creditLine).toBeDefined();
    expect(creditLine.account_name).toBe('퇴직급여충당부채');
    expect(creditLine.credit).toBe(15000000);
    expect(creditLine.debit).toBe(0);

    // 최상위 debit/credit/account_code 없어야 함
    expect(savedData.debit).toBeUndefined();
    expect(savedData.credit).toBeUndefined();
    expect(savedData.account_code).toBeUndefined();
  });

  it('충당금 0 이하 요청 시 400 반환 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user_master',
      userData: {
        company_code: 'COMP_001',
        role: 'master',
      },
    });

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      body: JSON.stringify({
        provision_amount: 0,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.mockEntryDoc.set).not.toHaveBeenCalled();
  });
});
