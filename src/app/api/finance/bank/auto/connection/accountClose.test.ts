import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  buildBankProvider: vi.fn(),
  getConnectionDoc: vi.fn(),
  removeConnectionAccount: vi.fn(),
  closeAccount: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/bank/providers/bankProviderFactory', () => ({
  buildBankProvider: mocks.buildBankProvider,
}));
vi.mock('@/lib/codef/codefConnectionStore', () => ({
  getConnectionDoc: mocks.getConnectionDoc,
  removeConnectionAccount: mocks.removeConnectionAccount,
  computeAccountHash: (acc: string) => `hmac_${acc}`,
  matchAccountHash: (stored: string, target: string) => stored === `hmac_${target}` || stored === target,
}));

import { DELETE } from './route';

describe('DELETE /api/finance/bank/auto/connection - 계좌번호 단위 해제', () => {
  const cc = 'COMP_CLOSE_TEST';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master',
      userData: { company_code: cc, role: 'master' },
    });
    mocks.closeAccount.mockResolvedValue({ ok: true });
    mocks.buildBankProvider.mockResolvedValue({
      ok: true,
      provider: {
        closeAccount: mocks.closeAccount,
      },
    });
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ biz_no: '220-81-62517' }),
        }),
      })),
    });
  });

  it('계좌번호(accountNo) 없이 호출 시 외부 호출 없이 400 반환', async () => {
    const req = new NextRequest('http://localhost/api/finance/bank/auto/connection?organization=0004', {
      method: 'DELETE',
    });
    const res = await DELETE(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('계좌번호');
    expect(mocks.closeAccount).not.toHaveBeenCalled();
    expect(mocks.removeConnectionAccount).not.toHaveBeenCalled();
  });

  it('계좌번호(accountNo)가 제공되면 해당 계좌번호로 closeAccount 호출 및 해시 단위 해제', async () => {
    const req = new NextRequest('http://localhost/api/finance/bank/auto/connection?organization=0004&accountNo=123-456-789', {
      method: 'DELETE',
    });
    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(mocks.closeAccount).toHaveBeenCalledWith({
      corpNum: '2208162517',
      bankCode: '0004',
      accountNo: '123-456-789',
    });
    expect(mocks.removeConnectionAccount).toHaveBeenCalledWith(
      cc,
      '0004',
      expect.anything(),
      'BANK',
      '123-456-789'
    );
  });
});
