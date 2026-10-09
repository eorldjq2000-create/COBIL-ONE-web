import { describe, expect, it } from 'vitest';
import { updateBatch } from './batchUpdate';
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
        set: (ref: any, data: any, opts?: any) => {
          if (opts?.merge && store.has(ref.path)) store.set(ref.path, { ...store.get(ref.path), ...data });
          else store.set(ref.path, data);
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

describe('batchUpdate', () => {
  const cc = 'TEST_CO';
  const actor = { uid: 'u_admin', company_code: cc, userData: { company_code: cc, role: 'master', branch_uid: 'b1' } };

  it('1. version 불일치 409 및 쓰기 0', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: {
        version: 2, status: 'DRAFT', form_id: 'COMWEL_ACQ_2026', lines: [],
      },
    });
    const res = await updateBatch(db, actor, 'b1', { version: 1 });
    expect(res.status).toBe(409);
    expect(res.code).toBe('VERSION_CONFLICT');
    expect(db.getLastStrictTx().getWrites()).toHaveLength(0);
  });

  it('2. 모르는 보충 필드 400 및 주민번호 포함 400 RRN_NOT_ALLOWED_HERE', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: {
        version: 1, status: 'DRAFT', form_id: 'COMWEL_ACQ_2026', lines: [{ uid: 'u1', supplement: {}, excluded: false }],
      },
    });
    const resUnknown = await updateBatch(db, actor, 'b1', { version: 1, lines: [{ uid: 'u1', supplement: { unknown_field: 'val' } }] });
    expect(resUnknown.status).toBe(400);

    const resRrn = await updateBatch(db, actor, 'b1', { version: 1, lines: [{ uid: 'u1', supplement: { job_code: '900101-1234567' } }] });
    expect(resRrn.status).toBe(400);
    expect(resRrn.code).toBe('RRN_NOT_ALLOWED_HERE');
    expect(db.getLastStrictTx().getWrites()).toHaveLength(0);
  });

  it('3. FILED 묶음 수정 시 409 INVALID_STATUS', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: { version: 1, status: 'FILED', form_id: 'COMWEL_ACQ_2026', lines: [] },
    });
    const res = await updateBatch(db, actor, 'b1', { version: 1 });
    expect(res.status).toBe(409);
    expect(res.code).toBe('INVALID_STATUS');
  });

  it('4. 제외 -> 예약 삭제, 재포함 시 타 묶음 확보 시 409 TARGET_IN_BATCH', async () => {
    const resKey = 'COMWEL__ACQ__NA__ev1';
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: {
        kind: 'ACQ', agency: 'COMWEL', version: 1, status: 'DRAFT', form_id: 'COMWEL_ACQ_2026',
        lines: [{ uid: 'u1', event_id: 'ev1', supplement: {}, excluded: false }],
      },
      [`Companies/${cc}/FilingReservations/${resKey}`]: { id: resKey, batch_id: 'b1', state: 'OPEN' },
    });

    // 제외 실행 -> 예약 삭제 확인
    const resDrop = await updateBatch(db, actor, 'b1', { version: 1, lines: [{ uid: 'u1', excluded: true }] });
    expect(resDrop.status).toBe(200);
    expect(db.getStore().has(`Companies/${cc}/FilingReservations/${resKey}`)).toBe(false);

    // 다른 묶음이 확보했다고 가정
    db.getStore().set(`Companies/${cc}/FilingReservations/${resKey}`, { id: resKey, batch_id: 'b_other', state: 'OPEN' });

    // 재포함 시도 -> 409 TARGET_IN_BATCH 및 쓰기 0
    const resReinclude = await updateBatch(db, actor, 'b1', { version: 2, lines: [{ uid: 'u1', excluded: false }] });
    expect(resReinclude.status).toBe(409);
    expect(resReinclude.code).toBe('TARGET_IN_BATCH');
    expect(db.getLastStrictTx().getWrites()).toHaveLength(0);
  });

  it('5. 변경 합 480 초과 시 400 TOO_MANY_CHANGES', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: { version: 1, status: 'DRAFT', form_id: 'COMWEL_ACQ_2026', lines: [] },
    });
    const dummyIds = Array.from({ length: 481 }, (_, i) => `ev_${i}`);
    const res = await updateBatch(db, actor, 'b1', { version: 1, add_event_ids: dummyIds });
    expect(res.status).toBe(400);
    expect(res.code).toBe('TOO_MANY_CHANGES');
  });

  it('6. InsuranceEvents 쓰기 0 검증', async () => {
    const db = createMockDb({
      [`Companies/${cc}/FilingBatches/b1`]: {
        kind: 'ACQ', agency: 'COMWEL', version: 1, status: 'GENERATED', form_id: 'COMWEL_ACQ_2026', lines: [],
      },
      [`Companies/${cc}/InsuranceEvents/ev2`]: { uid: 'u2', employee_name: '테스터', event_date: '2026-04-01' },
    });
    const res = await updateBatch(db, actor, 'b1', { version: 1, add_event_ids: ['ev2'] });
    expect(res.status).toBe(200);
    const writes = db.getLastStrictTx().getWrites();
    expect(writes.some((w: any) => String(w.ref.path).includes('InsuranceEvents'))).toBe(false);
  });
});
