import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
  adminDb: {},
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {},
}));

import * as cardsClaim from './finance/cards/claim/route';
import * as cashFlows from './finance/cash-flows/route';
import * as counterparties from './finance/counterparties/route';
import * as counterpartyDetail from './finance/counterparties/[id]/route';
import * as ledgerAging from './finance/ledger/aging/route';
import * as ledgerAllocations from './finance/ledger/allocations/route';
import * as ledgerVoid from './finance/ledger/allocations/[id]/void/route';
import * as ledgerManual from './finance/ledger/manual/route';
import * as ledger from './finance/ledger/route';
import * as ledgerSuggest from './finance/ledger/suggest/route';
import * as openingBalance from './finance/opening-balance/route';
import * as tax from './finance/tax/route';
import * as hrRecruiting from './hr/recruiting/route';
import * as inventoryExcelImport from './inventory/excel-import/route';
import * as productionSetPin from './production/set-pin/route';
import * as tradePipeline from './trade/pipeline/route';

interface RouteCase {
  name: string;
  handler: (req: NextRequest, ctx?: any) => Promise<Response>;
  url: string;
  method: string;
  ctx?: any;
}

const all16Routes: RouteCase[] = [
  { name: 'finance/cards/claim', handler: cardsClaim.POST, url: 'http://localhost/api/finance/cards/claim', method: 'POST' },
  { name: 'finance/cash-flows', handler: cashFlows.POST, url: 'http://localhost/api/finance/cash-flows', method: 'POST' },
  { name: 'finance/counterparties', handler: counterparties.GET, url: 'http://localhost/api/finance/counterparties', method: 'GET' },
  { name: 'finance/counterparties/[id]', handler: counterpartyDetail.PUT, url: 'http://localhost/api/finance/counterparties/1', method: 'PUT', ctx: { params: Promise.resolve({ id: '1' }) } },
  { name: 'finance/ledger/aging', handler: ledgerAging.GET, url: 'http://localhost/api/finance/ledger/aging', method: 'GET' },
  { name: 'finance/ledger/allocations', handler: ledgerAllocations.POST, url: 'http://localhost/api/finance/ledger/allocations', method: 'POST' },
  { name: 'finance/ledger/allocations/[id]/void', handler: ledgerVoid.POST, url: 'http://localhost/api/finance/ledger/allocations/1/void', method: 'POST', ctx: { params: Promise.resolve({ id: '1' }) } },
  { name: 'finance/ledger/manual', handler: ledgerManual.POST, url: 'http://localhost/api/finance/ledger/manual', method: 'POST' },
  { name: 'finance/ledger', handler: ledger.GET, url: 'http://localhost/api/finance/ledger', method: 'GET' },
  { name: 'finance/ledger/suggest', handler: ledgerSuggest.GET, url: 'http://localhost/api/finance/ledger/suggest', method: 'GET' },
  { name: 'finance/opening-balance', handler: openingBalance.GET, url: 'http://localhost/api/finance/opening-balance', method: 'GET' },
  { name: 'finance/tax', handler: tax.POST, url: 'http://localhost/api/finance/tax', method: 'POST' },
  { name: 'hr/recruiting', handler: hrRecruiting.POST, url: 'http://localhost/api/hr/recruiting', method: 'POST' },
  { name: 'inventory/excel-import', handler: inventoryExcelImport.POST, url: 'http://localhost/api/inventory/excel-import', method: 'POST' },
  { name: 'production/set-pin', handler: productionSetPin.POST, url: 'http://localhost/api/production/set-pin', method: 'POST' },
  { name: 'trade/pipeline', handler: tradePipeline.POST, url: 'http://localhost/api/trade/pipeline', method: 'POST' },
];

const routesCheckingCompanyCode: RouteCase[] = [
  { name: 'finance/cards/claim', handler: cardsClaim.POST, url: 'http://localhost/api/finance/cards/claim', method: 'POST' },
  { name: 'finance/counterparties', handler: counterparties.GET, url: 'http://localhost/api/finance/counterparties', method: 'GET' },
  { name: 'finance/counterparties/[id]', handler: counterpartyDetail.PUT, url: 'http://localhost/api/finance/counterparties/1', method: 'PUT', ctx: { params: Promise.resolve({ id: '1' }) } },
  { name: 'finance/ledger/aging', handler: ledgerAging.GET, url: 'http://localhost/api/finance/ledger/aging', method: 'GET' },
  { name: 'finance/ledger/allocations', handler: ledgerAllocations.POST, url: 'http://localhost/api/finance/ledger/allocations', method: 'POST' },
  { name: 'finance/ledger/allocations/[id]/void', handler: ledgerVoid.POST, url: 'http://localhost/api/finance/ledger/allocations/1/void', method: 'POST', ctx: { params: Promise.resolve({ id: '1' }) } },
  { name: 'finance/ledger/manual', handler: ledgerManual.POST, url: 'http://localhost/api/finance/ledger/manual', method: 'POST' },
  { name: 'finance/ledger', handler: ledger.GET, url: 'http://localhost/api/finance/ledger', method: 'GET' },
  { name: 'finance/ledger/suggest', handler: ledgerSuggest.GET, url: 'http://localhost/api/finance/ledger/suggest', method: 'GET' },
  { name: 'finance/tax', handler: tax.POST, url: 'http://localhost/api/finance/tax', method: 'POST' },
];

describe('BUG-1: 16개 라우트 verifyUser status 200 인증 실패 시 401 반환 검증', () => {
  it.each(all16Routes)('$name: verifyUser가 status 200이지만 userData/uid가 없을 때 401 반환', async ({ handler, url, method, ctx }) => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: null, userData: null });
    const req = new NextRequest(url, { method });
    const res = await handler(req, ctx);
    expect(res.status).toBe(401);
  });

  it.each(routesCheckingCompanyCode)('$name: verifyUser가 status 200이지만 company_code가 없을 때 401 반환', async ({ handler, url, method, ctx }) => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: {} });
    const req = new NextRequest(url, { method });
    const res = await handler(req, ctx);
    expect(res.status).toBe(401);
  });
});
