import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { handleMarkPoPaid } from '@/services/scm/scm-actions/purchaseOrderActions';
import { handleInboundCheck } from '@/services/scm/scm-actions/shipments';
import { hrService } from '@/services/hr.service';
import { POST as financePost } from '@/app/api/finance/route';
import { POST as agingJournalPost } from '@/app/api/finance/aging/journal/route';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'), increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: vi.fn(async () => ({ allowed: true })) }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: vi.fn(async () => true) }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: vi.fn(() => true) }));
vi.mock('@/lib/finance/arAging', () => ({
  computeArAging: vi.fn(() => ({ totalReceivables: 1000, currentAllowance: 0, requiredAllowance: 100, provisionDelta: 100 })),
}));
vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A', role: 'admin' } })),
}));

let activeDb: any;
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => activeDb,
  adminDb: {
    collection: (...args: any[]) => activeDb.collection(...args),
    runTransaction: (...args: any[]) => activeDb.runTransaction(...args),
  },
}));

function createMockEnv(isLocked: boolean) {
  let writes = 0;
  const inc = () => { writes++; };
  const mockTx = {
    get: vi.fn(async (ref: any) => {
      const col = ref?._col;
      if (col === 'AccountingLocks') return { exists: isLocked, data: () => ({ locked: isLocked }), empty: !isLocked, docs: [] };
      if (col === 'PurchaseOrders') {
        return {
          exists: true, empty: false, docs: [],
          data: () => ({
            status: 'APPROVED', total_amount: 100000, supplier_id: 'S1',
            items: [{ item_id: 'ITEM-1', quantity: 10, unit_price: 1000 }],
          }),
        };
      }
      if (col === 'Items') {
        return { empty: false, docs: [{ id: 'ITEM-1', ref: { id: 'ITEM-1' }, data: () => ({ item_id: 'ITEM-1', quantity: 10, unit_price: 1000 }) }] };
      }
      if (col === 'Inventory_Lists') return { exists: true, data: () => ({ is_deleted: false }), empty: false, docs: [] };
      if (col === 'ItemsStock') return { exists: true, data: () => ({ quantity: 50 }), empty: false, docs: [] };
      return { exists: false, data: () => ({}), empty: true, docs: [] };
    }),
    set: vi.fn(inc),
    update: vi.fn(inc),
    delete: vi.fn(inc),
  };

  const makeRef = (col: string, id = 'doc-1'): any => ({
    id, _col: col,
    collection: (sub: string) => makeRef(sub === 'Items' && col === 'Lists' ? 'ItemsStock' : sub, `${id}_${sub}`),
    doc: (subId?: string) => makeRef(col, subId || `${id}_sub`),
    where: () => ({
      get: vi.fn(async () => ({ empty: true, docs: [] })),
      where: () => ({ get: vi.fn(async () => ({ empty: true, docs: [] })) }),
    }),
    get: vi.fn(async () => {
      if (col === 'AccountingLocks') return { exists: isLocked, data: () => ({ locked: isLocked }), empty: !isLocked, docs: [] };
      if (col === 'SalesOrders' || col === 'Collections' || col === 'JournalEntries') return { empty: true, docs: [] };
      if (col === 'SystemSettings') return { exists: true, data: () => ({ posting_mode: 'AUTO' }), empty: false, docs: [] };
      return { exists: false, data: () => ({}), empty: true, docs: [] };
    }),
  });

  const mockDb = {
    collection: (col: string) => makeRef(col),
    batch: () => ({ set: vi.fn(inc), create: vi.fn(inc), update: vi.fn(inc), delete: vi.fn(inc), commit: vi.fn(async () => { inc(); }) }),
    runTransaction: vi.fn(async (fn: any) => fn(mockTx)),
  };

  return { mockDb, getWrites: () => writes };
}

describe('자동 전표 회계 월 마감 잠금 검증 (autoJournalLock)', () => {
  it('1. 발주 지급(handleMarkPoPaid): 마감된 달 409 + 쓰기 0회, 열린 달 200 + 쓰기 발생', async () => {
    const lockedEnv = createMockEnv(true);
    const lockedRes = await handleMarkPoPaid({
      payload: { order_id: 'PO-1', paid: true },
      companyRef: lockedEnv.mockDb.collection('Companies').doc('COMP-A'),
      adminDb: lockedEnv.mockDb, uid: 'u1', company_code: 'COMP-A',
    } as any);
    expect(lockedRes.status).toBe(409);
    expect((await lockedRes.json()).code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(lockedEnv.getWrites()).toBe(0);

    const openEnv = createMockEnv(false);
    const openRes = await handleMarkPoPaid({
      payload: { order_id: 'PO-1', paid: true },
      companyRef: openEnv.mockDb.collection('Companies').doc('COMP-A'),
      adminDb: openEnv.mockDb, uid: 'u1', company_code: 'COMP-A',
    } as any);
    expect(openRes.status).toBe(200);
    expect(openEnv.getWrites()).toBeGreaterThan(0);
  });

  it('2. 구매 입고(handleInboundCheck): 마감된 달 409 + 쓰기 0회, 열린 달 200 + 쓰기 발생', async () => {
    const lockedEnv = createMockEnv(true);
    const lockedRes = await handleInboundCheck({
      payload: { order_id: 'PO-1', warehouse_id: 'WH-1', items: [{ item_id: 'ITEM-1', good_qty: 5, defect_qty: 0 }] },
      companyRef: lockedEnv.mockDb.collection('Companies').doc('COMP-A'),
      adminDb: lockedEnv.mockDb, uid: 'u1', company_code: 'COMP-A',
    } as any);
    expect(lockedRes.status).toBe(409);
    expect((await lockedRes.json()).code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(lockedEnv.getWrites()).toBe(0);

    const openEnv = createMockEnv(false);
    const openRes = await handleInboundCheck({
      payload: { order_id: 'PO-1', warehouse_id: 'WH-1', items: [{ item_id: 'ITEM-1', good_qty: 5, defect_qty: 0 }] },
      companyRef: openEnv.mockDb.collection('Companies').doc('COMP-A'),
      adminDb: openEnv.mockDb, uid: 'u1', company_code: 'COMP-A',
    } as any);
    expect(openRes.status).toBe(200);
    expect(openEnv.getWrites()).toBeGreaterThan(0);
  });

  it('3. 급여 생성(hrService.createPayroll): 마감된 달 409 예외 + 쓰기 0회, 열린 달 생성 완료', async () => {
    const lockedEnv = createMockEnv(true);
    activeDb = lockedEnv.mockDb;
    await expect(
      hrService.createPayroll('COMP-A', {
        employee_name: '홍길동', base_salary: 3000000, month: '2026-10',
      }, { hasFinanceSubscription: true })
    ).rejects.toThrow(AccountingMonthLockedError);
    expect(lockedEnv.getWrites()).toBe(0);

    const openEnv = createMockEnv(false);
    activeDb = openEnv.mockDb;
    const result = await hrService.createPayroll('COMP-A', {
      employee_name: '홍길동', base_salary: 3000000, month: '2026-10',
    }, { hasFinanceSubscription: true });
    expect(result).toBeDefined();
    expect(openEnv.getWrites()).toBeGreaterThan(0);
  });

  it('4. 대손충당금(POST /api/finance/aging/journal): 마감된 달 409 + 쓰기 0회, 열린 달 200', async () => {
    const lockedEnv = createMockEnv(true);
    activeDb = lockedEnv.mockDb;
    const req = new NextRequest('http://localhost:3000/api/finance/aging/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idemp-key-test-1234' },
      body: JSON.stringify({}),
    });
    const lockedRes = await agingJournalPost(req);
    expect(lockedRes.status).toBe(409);
    expect((await lockedRes.json()).code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(lockedEnv.getWrites()).toBe(0);

    const openEnv = createMockEnv(false);
    activeDb = openEnv.mockDb;
    const openReq = new NextRequest('http://localhost:3000/api/finance/aging/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idemp-key-test-5678' },
      body: JSON.stringify({}),
    });
    const openRes = await agingJournalPost(openReq);
    expect(openRes.status).toBe(200);
    expect(openEnv.getWrites()).toBeGreaterThan(0);
  });

  it('5. 감가상각(POST /api/finance?action=DEPRECIATE_POST): 마감된 달 409 + 쓰기 0회, 열린 달 200', async () => {
    const depPayload = { cost: 10000000, salvage: 0, life: 5, currentYear: 1, method: 'DECLINING_BALANCE' };
    const lockedEnv = createMockEnv(true);
    activeDb = lockedEnv.mockDb;
    const req = new NextRequest('http://localhost:3000/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idemp-dep-lock-1' },
      body: JSON.stringify({ action: 'DEPRECIATE_POST', payload: depPayload }),
    });
    const lockedRes = await financePost(req);
    expect(lockedRes.status).toBe(409);
    expect((await lockedRes.json()).code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(lockedEnv.getWrites()).toBe(0);

    const openEnv = createMockEnv(false);
    activeDb = openEnv.mockDb;
    const openReq = new NextRequest('http://localhost:3000/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idemp-dep-lock-2' },
      body: JSON.stringify({ action: 'DEPRECIATE_POST', payload: depPayload }),
    });
    const openRes = await financePost(openReq);
    expect(openRes.status).toBe(200);
    expect(openEnv.getWrites()).toBeGreaterThan(0);
  });
});
