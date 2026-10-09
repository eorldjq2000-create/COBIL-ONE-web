import { describe, expect, it } from 'vitest';
import { markFiled, discardBatch } from './batchFinish';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

function createMockDb(seed: Record<string, any>) {
  const store = new Map<string, any>(Object.entries(seed));
  let lastStrictTx: StrictTransaction | null = null;

  const getDocRef = (path: string) => ({
    id: path.split('/').pop()!,
    path,
    get: async () => ({ exists: store.has(path), id: path.split('/').pop()!, ref: { path }, data: () => store.get(path) }),
  });

  const db: any = {
    collection: (col: string) => ({
      doc: (id: string) => ({
        id,
        path: `${col}/${id}`,
        get: async () => ({ exists: store.has(`${col}/${id}`), id, ref: { path: `${col}/${id}` }, data: () => store.get(`${col}/${id}`) }),
        collection: (sub: string) => ({
          doc: (subId: string) => getDocRef(`${col}/${id}/${sub}/${subId}`),
        }),
      }),
    }),
    runTransaction: async (cb: (tx: any) => Promise<any>) => {
      const underlyingTx = {
        get: async (ref: any) => ({
          exists: store.has(ref.path),
          data: () => store.get(ref.path),
          id: ref.id,
          ref: { path: ref.path },
        }),
        getAll: async (...refs: any[]) => refs.map((ref) => ({
          exists: store.has(ref.path),
          data: () => store.get(ref.path),
          id: ref.id,
          ref: { path: ref.path },
        })),
        create: (ref: any, data: any) => {
          if (store.has(ref.path)) throw new Error(`Document already exists: ${ref.path}`);
          store.set(ref.path, data);
        },
        update: (ref: any, data: any) => {
          if (!store.has(ref.path)) throw new Error(`Document not found: ${ref.path}`);
          store.set(ref.path, { ...store.get(ref.path), ...data });
        },
        delete: (ref: any) => { store.delete(ref.path); },
      };
      const strictTx = new StrictTransaction(underlyingTx);
      lastStrictTx = strictTx;
      return cb(strictTx);
    },
    getLastStrictTx: () => lastStrictTx,
    getStore: () => store,
  };
  return db;
}

describe('batchFinish', () => {
  const cc = 'TEST_CO';
  const actor = { uid: 'u_admin', company_code: cc, userData: { company_code: cc, role: 'master', branch_uid: 'b1' } };
  const resKey = 'COMWEL__ACQ__NA__ev1';

  it('1. DRAFT 묶음 제출 시 409 NOT_GENERATED', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: { status: 'DRAFT', kind: 'ACQ', agency: 'COMWEL', lines: [] },
    });
    const res = await markFiled(db, actor, 'b1', { agency_result: 'NO_ERROR' }, 'idem_1');
    expect(res.status).toBe(409);
    expect(res.code).toBe('NOT_GENERATED');
  });

  it('2. company_kind 본문에 포함 시 400 FORBIDDEN_INPUT', async () => {
    const db = createMockDb({});
    const res = await markFiled(db, actor, 'b1', { agency_result: 'NO_ERROR', company_kind: 'SELF' }, 'idem_1');
    expect(res.status).toBe(400);
    expect(res.code).toBe('FORBIDDEN_INPUT');
  });

  it('3. 정상 제출(NO_ERROR): 묶음 FILED 및 예약 FILED 변경', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: {
        status: 'GENERATED', kind: 'ACQ', agency: 'COMWEL', lines: [{ uid: 'u1', event_id: 'ev1', excluded: false }],
      },
      [`Companies/${cc}/FilingReservations/${resKey}`]: { id: resKey, batch_id: 'b1', state: 'OPEN' },
    });
    const res = await markFiled(db, actor, 'b1', { agency_result: 'NO_ERROR', receipt_no: 'RCP-123' }, 'idem_1');
    expect(res.status).toBe(200);
    expect(db.getStore().get(`Companies/${cc}/FilingBatches/b1`).status).toBe('FILED');
    expect(db.getStore().get(`Companies/${cc}/FilingReservations/${resKey}`).state).toBe('FILED');

    // 동일 멱등키 재요청 시 동일 결과
    const res2 = await markFiled(db, actor, 'b1', { agency_result: 'NO_ERROR', receipt_no: 'RCP-123' }, 'idem_1');
    expect(res2.status).toBe(200);
  });

  it('4. 기관 반송(HAD_ERRORS) 제출: 예약 RETURNED 변경', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: {
        status: 'GENERATED', kind: 'ACQ', agency: 'COMWEL', lines: [{ uid: 'u1', event_id: 'ev1', excluded: false }],
      },
      [`Companies/${cc}/FilingReservations/${resKey}`]: { id: resKey, batch_id: 'b1', state: 'OPEN' },
    });
    const res = await markFiled(db, actor, 'b1', { agency_result: 'HAD_ERRORS' }, 'idem_2');
    expect(res.status).toBe(200);
    expect(db.getStore().get(`Companies/${cc}/FilingReservations/${resKey}`).state).toBe('RETURNED');
  });

  it('5. 폐기(discardBatch): DRAFT/GENERATED 폐기 성공 및 예약 삭제', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: {
        status: 'DRAFT', kind: 'ACQ', agency: 'COMWEL', lines: [{ uid: 'u1', event_id: 'ev1', excluded: false }],
      },
      [`Companies/${cc}/FilingReservations/${resKey}`]: { id: resKey, batch_id: 'b1', state: 'OPEN' },
    });
    const res = await discardBatch(db, actor, 'b1');
    expect(res.status).toBe(200);
    expect(db.getStore().get(`Companies/${cc}/FilingBatches/b1`).status).toBe('DISCARDED');
    expect(db.getStore().has(`Companies/${cc}/FilingReservations/${resKey}`)).toBe(false);
  });

  it('6. FILED 상태 폐기 시 409 INVALID_STATUS', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: { status: 'FILED', kind: 'ACQ', agency: 'COMWEL', lines: [] },
    });
    const res = await discardBatch(db, actor, 'b1');
    expect(res.status).toBe(409);
    expect(res.code).toBe('INVALID_STATUS');
  });
});
