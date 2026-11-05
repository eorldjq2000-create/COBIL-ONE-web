import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  buildBankProvider: vi.fn(),
  getConnectionDoc: vi.fn(),
  saveConnectionAccount: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/finance/bank/bankProviderFactory', () => ({
  buildBankProvider: mocks.buildBankProvider,
}));
vi.mock('@/lib/codef/codefConnectionStore', () => ({
  getConnectionDoc: mocks.getConnectionDoc,
  saveConnectionAccount: mocks.saveConnectionAccount,
  computeAccountHash: (acc: string) => `hmac_${acc}`,
  matchAccountHash: (stored: string, target: string) => stored === `hmac_${target}` || stored === target,
}));

import { POST } from './route';

describe('POST /api/finance/bank/auto/connection - 은행 게이트 검증', () => {
  const cc = 'COMP_BANK_GATE';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master',
      userData: { company_code: cc, role: 'master' },
    });
    mocks.buildBankProvider.mockResolvedValue({
      ok: true,
      provider: {
        registerAccount: vi.fn().mockResolvedValue({ ok: true }),
      },
    });
    mocks.getConnectionDoc.mockResolvedValue({ accounts: [] });
  });

  it('bank_auto_enabled 가 true 인 회사는 addon_bank 부가옵션이 없어도 403 으로 막히지 않는다', async () => {
    const compDoc = {
      exists: true,
      data: () => ({
        bank_auto_enabled: true,
        biz_no: '220-81-62517',
      }),
    };
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(compDoc) })),
    });

    const req = new NextRequest('http://localhost/api/finance/bank/auto/connection', {
      method: 'POST',
      body: JSON.stringify({
        organization: '0004',
        accountNo: '123-456-789',
        password: 'pass',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  it('같은 은행(0004) 둘째 계좌 등록 시 기존 계좌를 덮어쓰지 않고 account_hash 로 전달된다', async () => {
    const compDoc = {
      exists: true,
      data: () => ({
        bank_auto_enabled: true,
        biz_no: '220-81-62517',
      }),
    };
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(compDoc) })),
    });

    const req = new NextRequest('http://localhost/api/finance/bank/auto/connection', {
      method: 'POST',
      body: JSON.stringify({
        organization: '0004',
        accountNo: '999-888-777',
        password: 'pass',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.saveConnectionAccount).toHaveBeenCalledWith(
      cc,
      expect.objectContaining({
        organization: '0004',
        kind: 'BANK',
        account_hash: expect.any(String),
      }),
      expect.any(String),
      expect.any(String),
      expect.anything()
    );
  });
});
