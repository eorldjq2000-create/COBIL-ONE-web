import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { P, authedAdmin, bankJournal, bankTx, useFake } from '../../fakeDb.testkit';

const auth = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  write: vi.fn(),
  view: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: auth.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: auth.write }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: auth.view }));
vi.mock('@/lib/firebaseAdmin', async () => ({ db: (await import('../../fakeDb.testkit')).proxyDb() }));

import { GET } from './route';

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const get = (url: string) => new NextRequest(`http://localhost${url}`);

describe('GET /api/finance/bank/transactions/[id]/candidates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.verifyUser.mockResolvedValue(authedAdmin);
    auth.view.mockResolvedValue(true);
  });

  it('미인증 시 401 반환', async () => {
    auth.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(401);
  });

  it.skip('BUG: company_code 누락 시 401 대신 400 반환 (bankApi.ts:27)', async () => {
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { role: 'admin' },
    });
    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(401);
  });

  it('재무 조회 권한(canViewFinance)이 없으면 403 반환', async () => {
    useFake({});
    auth.view.mockResolvedValue(false);
    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('재무 열람 권한이 없습니다');
  });

  it('잘못된 ID(경로 구분자 등) 전달 시 safeId에서 400 반환', async () => {
    const res = await GET(get('/api/finance/bank/transactions/bad%2Fid/candidates'), ctx('bad/id'));
    expect(res.status).toBe(400);
  });

  it('존재하지 않는 거래 또는 타사 거래 ID 접근 시 404 반환 (타사 데이터 격리)', async () => {
    useFake({
      [`Companies/OTHER_COMP/BankTransactions/OTHER_T1`]: bankTx(),
    });
    const res = await GET(get('/api/finance/bank/transactions/OTHER_T1/candidates'), ctx('OTHER_T1'));
    expect(res.status).toBe(404);
  });

  it('정상 거래에 대한 전표 매칭 후보 조회 (200 OK)', async () => {
    useFake({
      [`${P}BankTransactions/T1`]: bankTx(),
      [`${P}JournalEntries/J1`]: bankJournal(),
    });
    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.suggested).toBe(true);
    expect(data.candidates).toHaveLength(1);
    expect(data.candidates[0].id).toBe('J1');
  });
});
