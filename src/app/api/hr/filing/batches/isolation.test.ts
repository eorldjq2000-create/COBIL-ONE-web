import { describe, expect, it } from 'vitest';
import { createBatch } from '@/services/hr/filing/batchCreate';
import { getBatch, listBatches } from '@/services/hr/filing/batchRead';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

function createIsolationMockDb(seed: Record<string, any>) {
  const store = new Map<string, any>(Object.entries(seed));
  let lastStrictTx: StrictTransaction | null = null;

  const db: any = {
    collection: (col: string) => ({
      doc: (id: string) => ({
        id,
        path: `${col}/${id}`,
        get: async () => ({ exists: store.has(`${col}/${id}`), data: () => store.get(`${col}/${id}`), id }),
        collection: (sub: string) => ({
          doc: (subId: string) => ({
            id: subId,
            path: `${col}/${id}/${sub}/${subId}`,
            get: async () => ({
              exists: store.has(`${col}/${id}/${sub}/${subId}`),
              data: () => store.get(`${col}/${id}/${sub}/${subId}`),
              id: subId,
            }),
          }),
          orderBy: () => ({
            limit: (lim: number) => {
              const allDocs: any[] = [];
              const prefix = `${col}/${id}/${sub}/`;
              for (const [k, v] of store.entries()) {
                if (k.startsWith(prefix)) allDocs.push({ id: k.split('/').pop(), data: () => v });
              }
              return { get: async () => ({ docs: allDocs.slice(0, lim), size: allDocs.length }) };
            },
          }),
        }),
      }),
    }),
    runTransaction: async (cb: (tx: any) => Promise<any>) => {
      const underlyingTx = {
        get: async (ref: any) => ({
          exists: store.has(ref.path),
          data: () => store.get(ref.path),
          id: ref.id,
        }),
        getAll: async (...refs: any[]) => refs.map((ref) => ({
          exists: store.has(ref.path),
          data: () => store.get(ref.path),
          id: ref.id,
        })),
        create: (ref: any, data: any) => { store.set(ref.path, data); },
        set: (ref: any, data: any) => { store.set(ref.path, data); },
        update: (ref: any, data: any) => { store.set(ref.path, { ...store.get(ref.path), ...data }); },
        delete: (ref: any) => { store.delete(ref.path); },
      };
      const strictTx = new StrictTransaction(underlyingTx);
      lastStrictTx = strictTx;
      return cb(strictTx);
    },
    getLastStrictTx: () => lastStrictTx,
  };
  return db;
}

const ACTOR_A = {
  uid: 'u_user_a',
  company_code: 'COMP_A',
  userData: { role: 'admin', company_code: 'COMP_A' },
};

const ISOLATION_SEED = {
  'Companies/COMP_A': { branch_isolation: false },
  'Companies/COMP_B': { branch_isolation: false },
  'Companies/COMP_A/HrFilingProfile/main': {
    business_reg_no: '1111111111', insurance_site_no: '2222222222', employer_name: '대표A',
  },
  'Companies/COMP_B/InsuranceEvents/evt_comp_b': {
    uid: 'u_b', employee_name: '타사직원', event_date: '2026-05-01', filing_state: 'DRAFT',
  },
  'Companies/COMP_B/FilingBatches/batch_comp_b': {
    kind: 'ACQ', agency: 'COMWEL', status: 'DRAFT',
  },
  'Users/u_comp_b': {
    company_code: 'COMP_B', name: '타사직원2',
  },
};

describe('회사 테넌트 격리 (isolation.test.ts)', () => {
  it('1. 다른 회사의 이벤트 ID를 event_ids에 포함하면 404 EVENT_NOT_FOUND 및 쓰기 0이다', async () => {
    const db = createIsolationMockDb(ISOLATION_SEED);
    const res = await createBatch(db, ACTOR_A, {
      kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_comp_b'],
    }, 'KEY_ISO_1');

    expect(res.status).toBe(404);
    expect(res.code).toBe('EVENT_NOT_FOUND');
    expect(db.getLastStrictTx().getWrites()).toHaveLength(0);
  });

  it('2. 다른 회사의 직원을 uids에 포함하면 404 USER_NOT_FOUND 및 쓰기 0이다', async () => {
    const db = createIsolationMockDb(ISOLATION_SEED);
    const res = await createBatch(db, ACTOR_A, {
      kind: 'WAGE_TOTAL', agency: 'COMWEL', period: '2026', uids: ['u_comp_b'],
    }, 'KEY_ISO_2');

    expect(res.status).toBe(404);
    expect(res.code).toBe('USER_NOT_FOUND');
    expect(db.getLastStrictTx().getWrites()).toHaveLength(0);
  });

  it('3. 다른 회사의 묶음 ID로 상세 조회 시 없는 ID와 동일하게 404 BATCH_NOT_FOUND를 반환한다', async () => {
    const db = createIsolationMockDb(ISOLATION_SEED);
    const res = await getBatch(db, ACTOR_A, 'batch_comp_b');

    expect(res.status).toBe(404);
    expect(res.code).toBe('BATCH_NOT_FOUND');
  });

  it('4. 묶음 목록 조회 시 다른 회사의 묶음은 절대 노출되지 않는다', async () => {
    const db = createIsolationMockDb(ISOLATION_SEED);
    const res = await listBatches(db, ACTOR_A);

    expect(res.status).toBe(200);
    const items = (res.data as any).items;
    expect(items).toHaveLength(0);
  });
});
