import { describe, expect, it } from 'vitest';
import { getBatch, listBatches, eventMarks } from './batchRead';

function createMockReadDb(seed: Record<string, any>) {
  const store = new Map<string, any>(Object.entries(seed));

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
          where: (field: string, op: string, val: any) => {
            const matches: any[] = [];
            const prefix = `${col}/${id}/${sub}/`;
            for (const [k, v] of store.entries()) {
              if (!k.startsWith(prefix)) continue;
              if (op === '==' && v[field] === val) matches.push({ id: k.split('/').pop(), data: () => v });
              else if (op === 'in' && Array.isArray(val) && val.includes(v[field])) {
                matches.push({ id: k.split('/').pop(), data: () => v });
              }
            }
            return {
              where: (f2: string, op2: string, v2: any) => ({
                limit: (lim: number) => ({
                  get: async () => ({
                    docs: matches.filter((m) => (op2 === 'in' ? v2.includes(m.data()[f2]) : m.data()[f2] === v2)).slice(0, lim),
                    size: matches.length,
                  }),
                }),
                get: async () => ({
                  docs: matches.filter((m) => (op2 === 'in' ? v2.includes(m.data()[f2]) : m.data()[f2] === v2)),
                  size: matches.length,
                }),
              }),
              orderBy: () => ({
                limit: (lim: number) => ({
                  get: async () => ({ docs: matches.slice(0, lim), size: matches.length }),
                }),
              }),
              limit: (lim: number) => ({
                get: async () => ({ docs: matches.slice(0, lim), size: matches.length }),
              }),
              get: async () => ({ docs: matches, size: matches.length }),
            };
          },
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
  };
  return db;
}

const BRANCH_ACTOR = {
  uid: 'u_branch1',
  company_code: 'COMP_A',
  userData: { role: 'staff', branch_uid: 'BRANCH_1', allowed_branch_uids: ['BRANCH_1'] },
};

describe('batchRead service', () => {
  it('1. getBatch: 정상 조회 시 200, 다른 지점 묶음은 404를 반환한다 (D22①)', async () => {
    const seed = {
      'Companies/COMP_A': { branch_isolation: true },
      'Companies/COMP_A/FilingBatches/batch_my': { branch_uid: 'BRANCH_1', kind: 'ACQ', agency: 'COMWEL' },
      'Companies/COMP_A/FilingBatches/batch_other': { branch_uid: 'BRANCH_2', kind: 'ACQ', agency: 'COMWEL' },
    };
    const db = createMockReadDb(seed);

    const myRes = await getBatch(db, BRANCH_ACTOR, 'batch_my');
    expect(myRes.status).toBe(200);

    const otherRes = await getBatch(db, BRANCH_ACTOR, 'batch_other');
    expect(otherRes.status).toBe(404);
    expect(otherRes.code).toBe('BATCH_NOT_FOUND');
  });

  it('2. listBatches: 다른 지점 묶음 51개가 앞서도 지점 쿼리 필터에 의해 자기 지점 묶음이 조회된다', async () => {
    const seed: Record<string, any> = {
      'Companies/COMP_A': { branch_isolation: true },
      'Companies/COMP_A/FilingBatches/my_batch': {
        branch_uid: 'BRANCH_1', kind: 'ACQ', created_at: '2026-01-01T00:00:00.000Z',
      },
    };
    for (let i = 0; i < 55; i++) {
      seed[`Companies/COMP_A/FilingBatches/other_${i}`] = {
        branch_uid: 'BRANCH_2', kind: 'ACQ', created_at: `2026-05-01T00:00:${String(i).padStart(2, '0')}.000Z`,
      };
    }
    const db = createMockReadDb(seed);
    const res = await listBatches(db, BRANCH_ACTOR);

    expect(res.status).toBe(200);
    const items = (res.data as any).items;
    expect(items.some((it: any) => it.id === 'my_batch')).toBe(true);
    expect(items.every((it: any) => it.branch_uid === 'BRANCH_1')).toBe(true);
  });

  it('3. eventMarks: 지점 한정 사용자에게 다른 지점 예약 칩은 비노출된다', async () => {
    const seed = {
      'Companies/COMP_A': { branch_isolation: true },
      'Companies/COMP_A/FilingReservations/COMWEL__ACQ__NA__evt_1': {
        event_id: 'evt_1', agency: 'COMWEL', state: 'OPEN', batch_id: 'b1', branch_uid: 'BRANCH_1', kind: 'ACQ',
      },
      'Companies/COMP_A/FilingReservations/COMWEL__ACQ__NA__evt_2': {
        event_id: 'evt_2', agency: 'COMWEL', state: 'OPEN', batch_id: 'b2', branch_uid: 'BRANCH_2', kind: 'ACQ',
      },
    };
    const db = createMockReadDb(seed);
    const res = await eventMarks(db, BRANCH_ACTOR, ['evt_1', 'evt_2']);

    expect(res.status).toBe(200);
    const marks = res.data!;
    expect(marks).toHaveLength(1);
    expect(marks[0].event_id).toBe('evt_1');
  });
});
