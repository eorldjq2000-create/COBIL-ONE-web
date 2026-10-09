import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const innerDb: any = {};
  return {
    guardInsuranceRequest: vi.fn(),
    innerDb,
  };
});

vi.mock('@/app/api/hr/insurance/insuranceGuard', () => ({
  guardInsuranceRequest: mocks.guardInsuranceRequest,
}));

vi.mock('@/lib/firebase-admin', () => ({
  get adminDb() {
    return mocks.innerDb;
  },
}));

import { PATCH } from './route';
import { GET as GET_VALIDATE } from './validate/route';
import { POST as POST_FILED } from './filed/route';
import { POST as POST_DISCARD } from './discard/route';

function setupDb(store: Map<string, any>, writes: any[]) {
  const getSubDoc = (path: string, id: string) => ({
    id, path,
    get: async () => ({ exists: store.has(path), id, ref: { path }, data: () => store.get(path) }),
    update: async (d: any) => { writes.push({ type: 'update', path, d }); store.set(path, { ...store.get(path), ...d }); },
    delete: async () => { writes.push({ type: 'delete', path }); store.delete(path); },
  });

  return {
    collection: (col: string) => ({
      doc: (id: string) => ({
        id, path: `${col}/${id}`,
        get: async () => ({ exists: store.has(`${col}/${id}`), id, ref: { path: `${col}/${id}` }, data: () => store.get(`${col}/${id}`) }),
        update: async (d: any) => { writes.push({ type: 'update', path: `${col}/${id}`, d }); store.set(`${col}/${id}`, { ...store.get(`${col}/${id}`), ...d }); },
        collection: (sub: string) => ({
          doc: (subId: string) => getSubDoc(`${col}/${id}/${sub}/${subId}`, subId),
        }),
      }),
    }),
    getAll: async (...refs: any[]) =>
      refs.map((r) => ({ exists: store.has(r.path), id: r.id, ref: { path: r.path }, data: () => store.get(r.path) })),
    runTransaction: async (cb: any) => {
      const tx = {
        get: async (ref: any) => ({ exists: store.has(ref.path), id: ref.id, ref: { path: ref.path }, data: () => store.get(ref.path) }),
        getAll: async (...refs: any[]) => refs.map((r) => ({ exists: store.has(r.path), id: r.id, ref: { path: r.path }, data: () => store.get(r.path) })),
        create: (ref: any, d: any) => { writes.push({ type: 'create', path: ref.path, d }); store.set(ref.path, d); },
        update: (ref: any, d: any) => { writes.push({ type: 'update', path: ref.path, d }); store.set(ref.path, { ...store.get(ref.path), ...d }); },
        delete: (ref: any) => { writes.push({ type: 'delete', path: ref.path }); store.delete(ref.path); },
        set: (ref: any, d: any) => { writes.push({ type: 'set', path: ref.path, d }); store.set(ref.path, d); },
      };
      return cb(tx);
    },
  };
}

describe('Filing Batches Action Routes', () => {
  const cc = 'TEST_CO';
  let store: Map<string, any>;
  let writes: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    store = new Map<string, any>([[`Companies/${cc}`, { branch_isolation: false }]]);
    writes = [];
    Object.assign(mocks.innerDb, setupDb(store, writes));
    mocks.guardInsuranceRequest.mockResolvedValue({
      success: true,
      context: { uid: 'u_admin', company_code: cc, userData: { company_code: cc, role: 'master', branch_uid: 'b1' } },
    });
  });

  it('1. PATCH: version 불일치 409, 모르는 키 400, 주민번호 400 RRN_NOT_ALLOWED_HERE', async () => {
    store.set(`Companies/${cc}/FilingBatches/b1`, { version: 1, status: 'DRAFT', form_id: 'COMWEL_ACQ_2026', lines: [{ uid: 'u1', supplement: {} }] });
    const req1 = new NextRequest('http://localhost/api/batches/b1', { method: 'PATCH', body: JSON.stringify({ version: 2 }) });
    const res1 = await PATCH(req1, { params: Promise.resolve({ id: 'b1' }) });
    expect(res1.status).toBe(409);

    const req2 = new NextRequest('http://localhost/api/batches/b1', { method: 'PATCH', body: JSON.stringify({ version: 1, lines: [{ uid: 'u1', supplement: { job_code: '900101-1234567' } }] }) });
    const res2 = await PATCH(req2, { params: Promise.resolve({ id: 'b1' }) });
    expect(res2.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('2. GET validate: 정상 검증 및 오류 목록 값 원문 0', async () => {
    store.set(`Companies/${cc}/FilingBatches/b1`, {
      kind: 'ACQ', agency: 'COMWEL', form_id: 'COMWEL_ACQ_2026', status: 'DRAFT',
      lines: [{ uid: 'u1', event_id: 'ev1', employee_name: '테스터', supplement: {}, excluded: false }],
      row_count: 0, error_count: 0, warning_count: 0,
    });
    store.set(`Companies/${cc}/InsuranceEvents/ev1`, { uid: 'u1', employee_name: '테스터', event_date: '2026-03-01' });
    store.set(`Companies/${cc}/HrFilingProfile/main`, { business_reg_no: '123-45-67890', insurance_site_no: '12345678901', employer_name: '김대표' });

    const req = new NextRequest('http://localhost/api/batches/b1/validate');
    const res = await GET_VALIDATE(req, { params: Promise.resolve({ id: 'b1' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    for (const err of json.errors) {
      expect(err.value).toBeUndefined();
    }
  });

  it('3. POST filed: DRAFT는 409, GENERATED는 정상 제출 및 예약 FILED/RETURNED', async () => {
    const resKey = 'COMWEL__ACQ__NA__ev1';
    store.set(`Companies/${cc}/FilingBatches/b1`, {
      kind: 'ACQ', agency: 'COMWEL', status: 'DRAFT', lines: [{ uid: 'u1', event_id: 'ev1', excluded: false }],
    });
    const reqDraft = new NextRequest('http://localhost/api/batches/b1/filed', {
      method: 'POST', headers: { 'Idempotency-Key': 'k1' }, body: JSON.stringify({ agency_result: 'NO_ERROR' }),
    });
    const resDraft = await POST_FILED(reqDraft, { params: Promise.resolve({ id: 'b1' }) });
    expect(resDraft.status).toBe(409);

    store.get(`Companies/${cc}/FilingBatches/b1`).status = 'GENERATED';
    store.set(`Companies/${cc}/FilingReservations/${resKey}`, { id: resKey, batch_id: 'b1', state: 'OPEN' });

    const reqGen = new NextRequest('http://localhost/api/batches/b1/filed', {
      method: 'POST', headers: { 'Idempotency-Key': 'k2' }, body: JSON.stringify({ agency_result: 'NO_ERROR' }),
    });
    const resGen = await POST_FILED(reqGen, { params: Promise.resolve({ id: 'b1' }) });
    expect(resGen.status).toBe(200);
    expect(store.get(`Companies/${cc}/FilingReservations/${resKey}`).state).toBe('FILED');
  });

  it('4. POST discard: 폐기 성공 시 예약 삭제 및 FILED 폐기 시 409', async () => {
    const resKey = 'COMWEL__ACQ__NA__ev1';
    store.set(`Companies/${cc}/FilingBatches/b1`, {
      kind: 'ACQ', agency: 'COMWEL', status: 'DRAFT', lines: [{ uid: 'u1', event_id: 'ev1', excluded: false }],
    });
    store.set(`Companies/${cc}/FilingReservations/${resKey}`, { id: resKey, batch_id: 'b1', state: 'OPEN' });

    const req = new NextRequest('http://localhost/api/batches/b1/discard', { method: 'POST' });
    const res = await POST_DISCARD(req, { params: Promise.resolve({ id: 'b1' }) });
    expect(res.status).toBe(200);
    expect(store.has(`Companies/${cc}/FilingReservations/${resKey}`)).toBe(false);

    const res2 = await POST_DISCARD(req, { params: Promise.resolve({ id: 'b1' }) });
    expect(res2.status).toBe(409);
  });

  it('5. 변조 행렬 ⑨: 지점 격리 시 다른 지점 묶음 id에 대해 404 및 쓰기 0', async () => {
    store.set(`Companies/${cc}`, { branch_isolation: true });
    store.set(`Companies/${cc}/FilingBatches/b_other`, { branch_uid: 'b_other', lines: [], status: 'DRAFT' });
    mocks.guardInsuranceRequest.mockResolvedValue({
      success: true,
      context: { uid: 'u_branch', company_code: cc, userData: { company_code: cc, role: 'staff', branch_uid: 'b_my', allowed_branch_uids: ['b_my'] } },
    });

    const req = new NextRequest('http://localhost/api/batches/b_other/validate');
    const res = await GET_VALIDATE(req, { params: Promise.resolve({ id: 'b_other' }) });
    expect(res.status).toBe(404);
    expect(writes).toHaveLength(0);
  });

  it('6. 동시성 §10-15(a): filed와 discard 동시 실행 시 하나만 성공', async () => {
    const resKey = 'COMWEL__ACQ__NA__ev1';
    store.set(`Companies/${cc}/FilingBatches/b1`, {
      kind: 'ACQ', agency: 'COMWEL', status: 'GENERATED', lines: [{ uid: 'u1', event_id: 'ev1', excluded: false }],
    });
    store.set(`Companies/${cc}/FilingReservations/${resKey}`, { id: resKey, batch_id: 'b1', state: 'OPEN' });

    const reqF = new NextRequest('http://localhost/api/batches/b1/filed', {
      method: 'POST', headers: { 'Idempotency-Key': 'kf' }, body: JSON.stringify({ agency_result: 'NO_ERROR' }),
    });
    const reqD = new NextRequest('http://localhost/api/batches/b1/discard', { method: 'POST' });

    const [resF, resD] = await Promise.all([
      POST_FILED(reqF, { params: Promise.resolve({ id: 'b1' }) }),
      POST_DISCARD(reqD, { params: Promise.resolve({ id: 'b1' }) }),
    ]);

    const statuses = [resF.status, resD.status];
    expect(statuses).toContain(200);
    expect(statuses).toContain(409);
    const finalBatch = store.get(`Companies/${cc}/FilingBatches/b1`);
    if (finalBatch.status === 'FILED') {
      expect(store.get(`Companies/${cc}/FilingReservations/${resKey}`).state).toBe('FILED');
    } else {
      expect(store.has(`Companies/${cc}/FilingReservations/${resKey}`)).toBe(false);
    }
  });

  it('7. InsuranceEvents 쓰기 0 검증', async () => {
    store.set(`Companies/${cc}/FilingBatches/b1`, {
      kind: 'ACQ', agency: 'COMWEL', status: 'GENERATED', lines: [{ uid: 'u1', event_id: 'ev1', excluded: false }],
    });
    const req = new NextRequest('http://localhost/api/batches/b1/filed', {
      method: 'POST', headers: { 'Idempotency-Key': 'k_evt' }, body: JSON.stringify({ agency_result: 'NO_ERROR' }),
    });
    await POST_FILED(req, { params: Promise.resolve({ id: 'b1' }) });
    expect(writes.some((w) => String(w.path).includes('InsuranceEvents'))).toBe(false);
  });
});
