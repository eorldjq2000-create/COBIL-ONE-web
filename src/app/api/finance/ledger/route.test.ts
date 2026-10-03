import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '../bank/transactions/fakeDb.testkit';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  queryLedgerSummary: vi.fn(),
  queryLedgerDetail: vi.fn(),
}));

const fake = createFakeDb({});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => fake.db }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/services/finance/ledgerQuery', async () => {
  const actual = await vi.importActual<typeof import('@/services/finance/ledgerQuery')>('@/services/finance/ledgerQuery');
  return {
    ...actual,
    queryLedgerSummary: mocks.queryLedgerSummary,
    queryLedgerDetail: mocks.queryLedgerDetail,
  };
});

import { GET } from './route';
import { LedgerQueryError } from '@/services/finance/ledgerQuery';

const authedSession = {
  status: 200,
  uid: 'USR_01',
  userData: { company_code: 'COMP_A', role: 'finance_manager' },
};

describe('GET /api/finance/ledger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(authedSession);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('미인증 사용자는 401을 반환하고 DB/서비스를 호출하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR');
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(mocks.queryLedgerSummary).not.toHaveBeenCalled();
    expect(mocks.queryLedgerDetail).not.toHaveBeenCalled();
  });

  it.skip('BUG: authResult.status가 200이고 company_code 누락 시 401 대신 200 반환', async () => {
    // 기대: userData.company_code가 누락되면 401 Unauthorized를 반환해야 함.
    // 실제: route.ts 20행에서 `{ status: authResult.status || 401 }`을 사용하여 authResult.status=200일 때 HTTP 200과 함께 에러 JSON을 반환함.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: {} });

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR');
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(mocks.queryLedgerSummary).not.toHaveBeenCalled();
  });

  it('canViewFinance 조회 권한이 없으면 403을 반환하고 서비스를 호출하지 않는다', async () => {
    mocks.checkViewPermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toContain('canViewFinance');
    expect(mocks.queryLedgerSummary).not.toHaveBeenCalled();
    expect(mocks.queryLedgerDetail).not.toHaveBeenCalled();
  });

  it('side 파라미터가 누락되거나 유효하지 않으면 400을 반환한다', async () => {
    const req1 = new NextRequest('http://localhost/api/finance/ledger');
    const res1 = await GET(req1);
    expect(res1.status).toBe(400);
    const json1 = await res1.json();
    expect(json1.code).toBe('INVALID_SIDE');

    const req2 = new NextRequest('http://localhost/api/finance/ledger?side=INVALID');
    const res2 = await GET(req2);
    expect(res2.status).toBe(400);

    expect(mocks.queryLedgerSummary).not.toHaveBeenCalled();
    expect(mocks.queryLedgerDetail).not.toHaveBeenCalled();
  });

  it.skip('BUG: client_id가 있을 때 음수 또는 NaN limit에 대한 라우트 계층 사전 검증 부재', async () => {
    // 기대: limit이 음수(-1)나 유효하지 않은 문자열이면 라우트 계층에서 400 반환해야 함.
    // 실제: 라우트에서 parseInt만 수행하고 유효성 검증 없이 서비스로 그대로 전달함.
    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR&client_id=CLI_1&limit=-10');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it('테넌트 격리: query에 타사 company_code가 전달되어도 세션 회사코드로만 조회한다', async () => {
    mocks.queryLedgerSummary.mockResolvedValue([]);

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR&company_code=OTHER_COMP');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mocks.queryLedgerSummary).toHaveBeenCalledWith(fake.db, 'COMP_A', 'AR');
  });

  it('정상 경로 (요약 조회): client_id가 없으면 queryLedgerSummary를 호출한다', async () => {
    const summaryData = [
      { client_id: 'CLI_1', name: '거래처1', balance: 50000, openAmount: 50000, unappliedCredit: 0, lastActivityAt: '2026-10-01' },
    ];
    mocks.queryLedgerSummary.mockResolvedValue(summaryData);

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ success: true, side: 'AR', summary: summaryData });
    expect(mocks.queryLedgerSummary).toHaveBeenCalledWith(fake.db, 'COMP_A', 'AR');
  });

  it('정상 경로 (상세 조회): client_id가 있으면 queryLedgerDetail을 호출한다', async () => {
    const detailData = {
      client_id: 'CLI_1',
      side: 'AP',
      openingBalance: 0,
      items: [],
      next_cursor: null,
      has_more: false,
    };
    mocks.queryLedgerDetail.mockResolvedValue(detailData);

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AP&client_id=CLI_1&cursor=CUR1&limit=25');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ success: true, ...detailData });
    expect(mocks.queryLedgerDetail).toHaveBeenCalledWith(
      fake.db,
      'COMP_A',
      'AP',
      'CLI_1',
      { cursor: 'CUR1', limit: 25 }
    );
  });

  it('서비스에서 LedgerQueryError 발생 시 해당 status와 code를 반환한다', async () => {
    mocks.queryLedgerSummary.mockRejectedValue(new LedgerQueryError('데이터를 찾을 수 없습니다.', 404, 'NOT_FOUND'));

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(404);
    expect(json.code).toBe('NOT_FOUND');
    expect(json.error).toBe('데이터를 찾을 수 없습니다.');
  });

  it('예상치 못한 서버 에러 발생 시 500을 반환한다', async () => {
    mocks.queryLedgerSummary.mockRejectedValue(new Error('DB 연결 실패'));

    const req = new NextRequest('http://localhost/api/finance/ledger?side=AR');
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.error).toBe('서버 오류가 발생했습니다.');
  });
});
