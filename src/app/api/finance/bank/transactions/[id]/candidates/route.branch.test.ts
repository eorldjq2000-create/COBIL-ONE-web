import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { P, bankJournal, bankTx, useFake } from '../../fakeDb.testkit';

const auth = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  write: vi.fn(),
  view: vi.fn(),
}));

let companyGetCount = 0;

vi.mock('@/lib/api-auth', () => ({ verifyUser: auth.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: auth.write }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: auth.view }));
vi.mock('@/lib/firebaseAdmin', async () => {
  const testkit = await import('../../fakeDb.testkit');
  const baseProxy = testkit.proxyDb();
  return {
    db: {
      collection: (n: string) => {
        const col = baseProxy.collection(n);
        if (n === 'Companies') {
          return {
            ...col,
            doc: (id?: string) => {
              const docRef = col.doc(id);
              return {
                ...docRef,
                get: async () => {
                  if (id === 'C1') companyGetCount++;
                  return docRef.get();
                },
              };
            },
          };
        }
        return col;
      },
      runTransaction: baseProxy.runTransaction,
    },
  };
});

import { GET } from './route';

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const get = (url: string) => new NextRequest(`http://localhost${url}`);

describe('GET /api/finance/bank/transactions/[id]/candidates branch isolation (BRF2)', () => {
  const seedData = (branchIsolation: boolean) => ({
    [`${P}`.slice(0, -1)]: { branch_isolation: branchIsolation },
    [`${P}BankTransactions/T1`]: bankTx(),
    [`${P}JournalEntries/J1`]: bankJournal({ branch_uid: 'B1' }),
    [`${P}JournalEntries/J2`]: bankJournal({ branch_uid: 'B2' }),
    [`${P}JournalEntries/J3`]: bankJournal({ branch_uid: '공통' }),
    [`${P}JournalEntries/J4`]: bankJournal(),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    companyGetCount = 0;
    auth.view.mockResolvedValue(true);
  });

  it('(a) off·지점 직원 → 응답 = 변경 전과 동일 (픽스처 B1, B2, 공통, 필드 없음)', async () => {
    useFake(seedData(false));
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: 'C1', role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    const ids = data.candidates.map((c: { id: string }) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['J1', 'J2', 'J3', 'J4']));
    expect(ids.length).toBe(4);
  });

  it('(b) on·B1 → B1+공통, 필드 없음 및 B2 제외', async () => {
    useFake(seedData(true));
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: 'C1', role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    const ids = data.candidates.map((c: { id: string }) => c.id);
    expect(ids).toContain('J1');
    expect(ids).toContain('J3');
    expect(ids).not.toContain('J2');
    expect(ids).not.toContain('J4');
    expect(ids.length).toBe(2);
  });

  it('(c) on·이사·master → 전부 조회', async () => {
    useFake(seedData(true));
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_master',
      userData: { company_code: 'C1', role: 'master', branch_uid: 'B1' },
    });

    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    const ids = data.candidates.map((c: { id: string }) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['J1', 'J2', 'J3', 'J4']));
    expect(ids.length).toBe(4);
  });

  it('(d) Companies 읽기 1회', async () => {
    useFake(seedData(true));
    auth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: 'C1', role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'));
    expect(res.status).toBe(200);
    expect(companyGetCount).toBe(1);
  });
});
