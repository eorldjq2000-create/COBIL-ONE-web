import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { collection: vi.fn(), get: vi.fn() },
  settleSetMock: vi.fn().mockResolvedValue({}),
  settleUpdateMock: vi.fn().mockResolvedValue({}),
  inputSetMock: vi.fn().mockResolvedValue({}),
  payrollSnap: { docs: [] as any[] },
  settleGetMock: vi.fn(),
  inputGetMock: vi.fn(),
  userGetMock: vi.fn(),
  journalSnap: { docs: [] as any[] },
  locksGetMock: vi.fn().mockResolvedValue({ exists: true, data: () => ({ locked: true }) }),
}));

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb), getAdminApp: vi.fn() }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import {
  saveDeductionInput,
  runYearEndSettlement,
  confirmSettlement,
  getDocumentData,
} from './yearEndService';

describe('yearEndService unit & edge tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn(() => mocks.mockCompanyDoc),
        };
      }
      if (name === 'Users') {
        return { doc: vi.fn(() => ({ get: mocks.userGetMock })) };
      }
      return {};
    });

    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'Payrolls') {
        return {
          where: vi.fn(() => ({
            where: vi.fn(() => ({
              get: vi.fn().mockResolvedValue(mocks.payrollSnap),
            })),
          })),
        };
      }
      if (sub === 'YearEndSettlements') {
        return {
          doc: vi.fn(() => ({
            get: mocks.settleGetMock,
            set: mocks.settleSetMock,
            update: mocks.settleUpdateMock,
          })),
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ docs: [] }),
          })),
        };
      }
      if (sub === 'YearEndDeductionInputs') {
        return {
          doc: vi.fn(() => ({
            get: mocks.inputGetMock,
            set: mocks.inputSetMock,
          })),
        };
      }
      if (sub === 'JournalEntries') {
        return {
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue(mocks.journalSnap),
          })),
        };
      }
      if (sub === 'PayrollLocks') {
        return { doc: vi.fn(() => ({ get: mocks.locksGetMock })) };
      }
      return {};
    });
    mocks.mockCompanyDoc.get = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ name: '테스트회사', business_number: '123-45-67890' }),
    });
  });

  it('1. 타 회사 uid 입력 PUT: 404 및 쓰기 mock 0회', async () => {
    mocks.userGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'OTHER_CO' }),
    });
    const res = await saveDeductionInput('MY_CO', 2026, 'u_other', { dependents_count: 1 }, 'op1');
    expect(res.statusCode).toBe(404);
    expect(mocks.inputSetMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('2. 확정된 정산 존재 시 inputs PUT: 409 및 쓰기 mock 0회', async () => {
    mocks.userGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'MY_CO' }),
    });
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ state: 'CONFIRMED' }),
    });
    const res = await saveDeductionInput('MY_CO', 2026, 'u1', { dependents_count: 2 }, 'op1');
    expect(res.statusCode).toBe(409);
    expect(mocks.inputSetMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('3. acknowledgeUnverified 없이 CONFIRMED 시도: 400 및 쓰기 mock 0회', async () => {
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ state: 'DRAFT', verified: false }),
    });
    const res = await confirmSettlement('MY_CO', 2026, 'u1', { state: 'CONFIRMED' }, 'op1');
    expect(res.statusCode).toBe(400);
    expect(mocks.settleUpdateMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('4. CONFIRMED 정산 재실행 시 해당 문서 set 0회', async () => {
    mocks.payrollSnap.docs = [
      { id: 'p1', data: () => ({ employee_uid: 'u_conf', month: '2026-03', gross: 3000000 }) },
    ];
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ state: 'CONFIRMED' }),
    });

    const res = await runYearEndSettlement('MY_CO', 2026, 'op1');
    expect(res.success).toBe(true);
    expect(res.skipped_confirmed).toBe(1);
    expect(mocks.settleSetMock).toHaveBeenCalledTimes(0);
  });

  it('5. run 2회 연속 같은 결과(결정적) 문서 수 불변', async () => {
    mocks.payrollSnap.docs = [
      { id: 'p1', data: () => ({ employee_uid: 'u1', month: '2026-01', gross: 3000000, nonTaxable: 200000, taxablePay: 2800000 }) },
    ];
    mocks.settleGetMock.mockResolvedValue({ exists: false });
    mocks.inputGetMock.mockResolvedValue({ exists: false });

    const run1 = await runYearEndSettlement('MY_CO', 2026, 'op1');
    const run2 = await runYearEndSettlement('MY_CO', 2026, 'op1');

    expect(run1.processed).toBe(1);
    expect(run2.processed).toBe(1);
    expect(run1.settlements?.[0]?.computed?.determinedTax).toBe(run2.settlements?.[0]?.computed?.determinedTax);
  });

  it('6. 직원 A 계산 오류(NaN)가 직원 B 저장을 막지 않음', async () => {
    mocks.payrollSnap.docs = [
      { id: 'pA', data: () => ({ employee_uid: 'uA', month: '2026-01', gross: NaN, taxablePay: NaN }) },
      { id: 'pB', data: () => ({ employee_uid: 'uB', month: '2026-01', gross: 3000000, nonTaxable: 200000, taxablePay: 2800000 }) },
    ];
    mocks.settleGetMock.mockResolvedValue({ exists: false });
    mocks.inputGetMock.mockResolvedValue({ exists: false });

    const res = await runYearEndSettlement('MY_CO', 2026, 'op1');
    expect(res.success).toBe(true);
    expect(res.processed).toBe(1);
    expect(res.warnings?.some((w: any) => w.uid === 'uA' && w.warning === 'COMPUTE_FAILED')).toBe(true);
    expect(mocks.settleSetMock).toHaveBeenCalledTimes(1);
  });

  it('7. documents receipt / statement 변환 및 주민번호 13자리 0건', async () => {
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({
        uid: 'u1',
        employee_name: '홍길동',
        annual: { gross: 36000000, nonTaxable: 2400000, taxablePay: 33600000, pension: 1500000, health: 1200000, ltc: 150000, employment: 300000, paidTax: 500000, localTaxPaid: 50000 },
        computed: { determinedTax: 400000, determinedLocalTax: 40000, settlement: -100000, localSettlement: -10000 },
      }),
    });

    const resReceipt = await getDocumentData('MY_CO', 2026, 'receipt', 'u1');
    expect(resReceipt.success).toBe(true);
    const jsonStr = JSON.stringify(resReceipt);
    expect(jsonStr.match(/(?<!\d)\d{6}-\d{7}(?!\d)/g) ?? []).toHaveLength(0);
    expect(jsonStr.match(/(?<!\d)\d{13}(?!\d)/g) ?? []).toHaveLength(0);
  });
});
