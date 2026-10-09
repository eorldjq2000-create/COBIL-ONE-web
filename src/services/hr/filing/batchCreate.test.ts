import { describe, expect, it } from 'vitest';
import { createBatch } from './batchCreate';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

function createMockDb(seed: Record<string, any>) {
  const store = new Map<string, any>(Object.entries(seed));
  let lastStrictTx: StrictTransaction | null = null;

  const getDocRef = (path: string) => ({
    id: path.split('/').pop()!,
    path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
  });

  const db: any = {
    collection: (col: string) => ({
      doc: (id?: string) => {
        const docId = id || `gen_${Math.random().toString(36).slice(2, 7)}`;
        return {
          id: docId,
          path: `${col}/${docId}`,
          get: async () => ({ exists: store.has(`${col}/${docId}`), data: () => store.get(`${col}/${docId}`) }),
          collection: (sub: string) => ({
            doc: (subId?: string) => {
              const sId = subId || `gen_${Math.random().toString(36).slice(2, 7)}`;
              return getDocRef(`${col}/${docId}/${sub}/${sId}`);
            },
          }),
        };
      },
    }),
    runTransaction: async (cb: (tx: any) => Promise<any>) => {
      for (let attempt = 0; attempt < 3; attempt++) {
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
          create: (ref: any, data: any) => {
            if (store.has(ref.path)) throw new Error(`Document already exists: ${ref.path}`);
            store.set(ref.path, data);
          },
          set: (ref: any, data: any, opts?: any) => {
            if (opts?.merge && store.has(ref.path)) {
              store.set(ref.path, { ...store.get(ref.path), ...data });
            } else {
              store.set(ref.path, data);
            }
          },
          update: (ref: any, data: any) => {
            if (!store.has(ref.path)) throw new Error(`Document not found: ${ref.path}`);
            store.set(ref.path, { ...store.get(ref.path), ...data });
          },
          delete: (ref: any) => { store.delete(ref.path); },
        };
        const strictTx = new StrictTransaction(underlyingTx);
        lastStrictTx = strictTx;
        try {
          return await cb(strictTx);
        } catch (err: any) {
          if (attempt === 2 || !String(err?.message || '').includes('already exists')) throw err;
        }
      }
    },
    getLastStrictTx: () => lastStrictTx,
    getStore: () => store,
  };
  return db;
}

const ACTOR = { uid: 'u_admin', company_code: 'COMP_A', userData: { role: 'admin', company_code: 'COMP_A' } };

const BASE_SEED = {
  'Companies/COMP_A': { branch_isolation: false },
  'Companies/COMP_A/HrFilingProfile/main': { business_reg_no: '1234567890', insurance_site_no: '9876543210', employer_name: '대표자' },
  'Companies/COMP_A/InsuranceEvents/evt_1': { uid: 'u_1', employee_name: '홍길동', event_date: '2026-05-01', filing_state: 'DRAFT' },
  'Companies/COMP_A/InsuranceEvents/evt_2': { uid: 'u_2', employee_name: '이순신', event_date: '2026-05-02', filing_state: 'DRAFT' },
};

describe('batchCreate service', () => {
  it('1. 묶음 생성 성공 시 쓰기 수 = 묶음 1 + 예약 n + 멱등 1 이고 InsuranceEvents 쓰기는 0이다', async () => {
    const db = createMockDb(BASE_SEED);
    const body = { kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1', 'evt_2'] };
    const res = await createBatch(db, ACTOR, body, 'KEY_001');

    expect(res.status).toBe(201);
    const writes = db.getLastStrictTx().getWrites();
    expect(writes).toHaveLength(4); // 묶음 1 + 예약 2 + 멱등 1
    const eventWrites = writes.filter((w: any) => w.ref.path.includes('InsuranceEvents'));
    expect(eventWrites).toHaveLength(0); // InsuranceEvents 쓰기 0
  });

  it('2. 같은 대상·같은 기관 생성 시 둘째는 409 TARGET_IN_BATCH 이고 쓰기는 0이다', async () => {
    const db = createMockDb(BASE_SEED);
    const body = { kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'] };
    await createBatch(db, ACTOR, body, 'KEY_001');

    const res2 = await createBatch(db, ACTOR, body, 'KEY_002');
    expect(res2.status).toBe(409);
    expect(res2.code).toBe('TARGET_IN_BATCH');
    const writes2 = db.getLastStrictTx().getWrites();
    expect(writes2).toHaveLength(0); // 쓰기 0
  });

  it('3. 같은 이벤트라도 다른 기관(COMWEL, NPS, NHIS)은 각각 성공한다', async () => {
    const db = createMockDb(BASE_SEED);
    const r1 = await createBatch(db, ACTOR, { kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'] }, 'K1');
    const r2 = await createBatch(db, ACTOR, { kind: 'ACQ', agency: 'NPS', event_ids: ['evt_1'] }, 'K2');
    const r3 = await createBatch(db, ACTOR, { kind: 'ACQ', agency: 'NHIS', event_ids: ['evt_1'] }, 'K3');

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(201);
  });

  it('4. 사건 연도 혼합 시 400 MIXED_EVENT_YEAR·쓰기 0 이며 2027 단독은 서식 없으므로 409', async () => {
    const seed = {
      ...BASE_SEED,
      'Companies/COMP_A/InsuranceEvents/evt_2026': { uid: 'u_1', event_date: '2026-12-31' },
      'Companies/COMP_A/InsuranceEvents/evt_2027': { uid: 'u_2', event_date: '2027-01-01' },
    };
    const db = createMockDb(seed);
    const mixed = await createBatch(db, ACTOR, { kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_2026', 'evt_2027'] }, 'K_MIX');
    expect(mixed.status).toBe(400);
    expect(mixed.code).toBe('MIXED_EVENT_YEAR');
    expect(db.getLastStrictTx().getWrites()).toHaveLength(0);

    const year2027 = await createBatch(db, ACTOR, { kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_2027'] }, 'K_2027');
    expect(year2027.status).toBe(409);
    expect(year2027.code).toBe('FORM_NOT_AVAILABLE');
  });

  it('5. RETURNED 예약은 일반 생성 시 409 NEEDS_CORRECTION 이고, 정정 생성 시 성공하며 예약 이월된다', async () => {
    const origBatchId = 'batch_orig_1';
    const seed = {
      ...BASE_SEED,
      [`Companies/COMP_A/FilingBatches/${origBatchId}`]: {
        status: 'FILED', agency_result: 'HAD_ERRORS', agency: 'COMWEL', kind: 'ACQ', period: null,
      },
      'Companies/COMP_A/FilingReservations/COMWEL__ACQ__NA__evt_1': {
        state: 'RETURNED', batch_id: origBatchId, agency: 'COMWEL', kind: 'ACQ',
      },
    };
    const db = createMockDb(seed);
    const normal = await createBatch(db, ACTOR, { kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'] }, 'K_NORM');
    expect(normal.status).toBe(409);
    expect(normal.code).toBe('NEEDS_CORRECTION');

    const correct = await createBatch(db, ACTOR, {
      kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'], correction_of_batch_id: origBatchId,
    }, 'K_CORR');
    expect(correct.status).toBe(201);
  });

  it('6. 정확히 450줄 생성 시 쓰기 수는 452이다', async () => {
    const seed: Record<string, any> = { ...BASE_SEED };
    const eventIds: string[] = [];
    for (let i = 0; i < 450; i++) {
      const eid = `evt_bulk_${i}`;
      seed[`Companies/COMP_A/InsuranceEvents/${eid}`] = { uid: `u_bulk_${i}`, event_date: '2026-06-01' };
      eventIds.push(eid);
    }
    const db = createMockDb(seed);
    const res = await createBatch(db, ACTOR, { kind: 'ACQ', agency: 'COMWEL', event_ids: eventIds }, 'K_450');
    expect(res.status).toBe(201);
    expect(db.getLastStrictTx().getWrites()).toHaveLength(452); // 450 예약 + 1 묶음 + 1 멱등
  });

  it('7. 읽기를 쓰기 뒤로 옮기면 StrictTransaction에 의해 즉시 에러가 발생한다', async () => {
    const db = createMockDb(BASE_SEED);
    await expect(db.runTransaction(async (tx: any) => {
      tx.create({ path: 'dummy' }, { a: 1 });
      await tx.get({ path: 'dummy' });
    })).rejects.toThrow('reads before writes');
  });

  it('8. 서로 다른 Idempotency-Key로 같은 대상을 동시 생성 시 하나만 성공한다', async () => {
    const db = createMockDb(BASE_SEED);
    const body = { kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'] };
    const p1 = createBatch(db, ACTOR, body, 'RACE_1');
    const p2 = createBatch(db, ACTOR, body, 'RACE_2');
    const [r1, r2] = await Promise.all([p1, p2]);

    const statuses = [r1.status, r2.status];
    expect(statuses).toContain(201);
    expect(statuses).toContain(409);
  });
});
