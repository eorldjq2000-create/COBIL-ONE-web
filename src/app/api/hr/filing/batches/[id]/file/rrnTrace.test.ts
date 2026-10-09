import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  guardInsuranceRequest: vi.fn(),
  writeEvent: vi.fn(),
  apiErrorSpy: vi.fn(),
  innerDb: {} as any,
}));

vi.mock('@/app/api/hr/insurance/insuranceGuard', () => ({
  guardInsuranceRequest: mocks.guardInsuranceRequest,
}));

vi.mock('@/lib/firebase-admin', () => ({
  get adminDb() { return mocks.innerDb; },
}));

vi.mock('@/lib/audit/accessLog', () => ({
  writeEvent: mocks.writeEvent,
}));

vi.mock('@/lib/apiErrorResponse', () => ({
  apiError: (err: any) => {
    mocks.apiErrorSpy(err);
    return new Response(JSON.stringify({ error: 'Server Error' }), { status: 500 });
  },
}));

import { POST } from './route';

describe('rrnTrace: Zero RRN leak across 4 scenarios (§10-13)', () => {
  const captured: string[] = [];
  const logCapture = (...args: any[]) => {
    try { captured.push(JSON.stringify(args)); } catch { captured.push(String(args)); }
  };

  function setupDb() {
    const store = new Map<string, any>();
    store.set('Companies/COMP_A/FilingBatches/b1', {
      id: 'b1', form_id: 'COMWEL_ACQ_2026', status: 'DRAFT', generated_count: 0,
      lines: [{ uid: 'u1', employee_name: '홍길동', event_id: 'e1', excluded: false }],
    });
    store.set('Companies/COMP_A/InsuranceEvents/e1', {
      id: 'e1', uid: 'u1', event_date: '2026-03-01', user_name: '홍길동', reason_code: '1', insurance_types: ['NATIONAL_PENSION'],
    });
    store.set('Companies/COMP_A/InsuranceStatuses/u1', { uid: 'u1', employee_name: '홍길동' });
    store.set('Companies/COMP_A/HrFilingProfile/main', {
      company_name: '회사', employer_name: '대표', business_reg_no: '123-45-67890', insurance_site_no: '12345678901',
    });

    const getSubDoc = (path: string, id: string) => ({
      id, path,
      get: async () => ({ exists: store.has(path), id, ref: { path }, updateTime: { toMillis: () => 1000 }, data: () => store.get(path) }),
    });

    return {
      doc: (p: string) => ({
        path: p,
        get: async () => ({ exists: store.has(p), id: p.split('/').pop(), ref: { path: p }, updateTime: { toMillis: () => 1000 }, data: () => store.get(p) }),
        collection: (sub: string) => ({ doc: (subId: string) => getSubDoc(`${p}/${sub}/${subId}`, subId) }),
      }),
      collection: (col: string) => ({
        doc: (id: string) => ({
          id, path: `${col}/${id}`,
          get: async () => ({ exists: store.has(`${col}/${id}`), id, ref: { path: `${col}/${id}` }, updateTime: { toMillis: () => 1000 }, data: () => store.get(`${col}/${id}`) }),
          collection: (sub: string) => ({ doc: (subId: string) => getSubDoc(`${col}/${id}/${sub}/${subId}`, subId) }),
        }),
      }),
      getAll: async (...refs: any[]) => refs.map((r) => ({ exists: store.has(r.path), id: r.id, ref: { path: r.path }, updateTime: { toMillis: () => 1000 }, data: () => store.get(r.path) })),
      runTransaction: async (cb: any) => cb({
        get: async (ref: any) => ({ exists: store.has(ref.path), id: ref.id, ref: { path: ref.path }, updateTime: { toMillis: () => 1000 }, data: () => store.get(ref.path) }),
        getAll: async (...refs: any[]) => refs.map((r) => ({ exists: store.has(r.path), id: r.id, ref: { path: r.path }, updateTime: { toMillis: () => 1000 }, data: () => store.get(r.path) })),
        update: (ref: any, d: any) => { logCapture('tx.update', ref.path, d); store.set(ref.path, { ...store.get(ref.path), ...d }); },
      }),
    };
  }

  beforeEach(() => {
    captured.length = 0;
    mocks.innerDb = setupDb();
    mocks.guardInsuranceRequest.mockReset().mockResolvedValue({
      success: true,
      context: { uid: 'u_admin', company_code: 'COMP_A', userData: { role: 'admin' } },
    });
    mocks.writeEvent.mockReset().mockImplementation(async (...args: any[]) => {
      logCapture('writeEvent', args);
    });
    mocks.apiErrorSpy.mockReset();

    vi.spyOn(console, 'log').mockImplementation((...args) => logCapture('console.log', args));
    vi.spyOn(console, 'info').mockImplementation((...args) => logCapture('console.info', args));
    vi.spyOn(console, 'debug').mockImplementation((...args) => logCapture('console.debug', args));
    vi.spyOn(console, 'warn').mockImplementation((...args) => logCapture('console.warn', args));
    vi.spyOn(console, 'error').mockImplementation((...args) => logCapture('console.error', args));
  });

  it('leaves ZERO RRN trace across normal, 422, 503, and thrown exception runs', async () => {
    const rrn1 = '900101-1234567';
    const rrn2 = '9001011234567';
    const rrnBad1 = '901301-1234567';
    const rrnBad2 = '9013011234567';

    // 1. 정상 (200)
    const req1 = new NextRequest('http://localhost/api/hr/filing/batches/b1/file', {
      method: 'POST', body: JSON.stringify({ rrn: { u1: rrn1 } }),
    });
    const res1 = await POST(req1, { params: Promise.resolve({ id: 'b1' }) });
    expect(res1.status).toBe(200);

    // 2. 422 검증 오류
    const req2 = new NextRequest('http://localhost/api/hr/filing/batches/b1/file', {
      method: 'POST', body: JSON.stringify({ rrn: { u1: rrnBad1 } }),
    });
    const res2 = await POST(req2, { params: Promise.resolve({ id: 'b1' }) });
    expect(res2.status).toBe(422);

    // 3. 503 접속기록 실패
    mocks.writeEvent.mockRejectedValueOnce(new Error('Audit DB Down'));
    const req3 = new NextRequest('http://localhost/api/hr/filing/batches/b1/file', {
      method: 'POST', body: JSON.stringify({ rrn: { u1: rrn1 } }),
    });
    const res3 = await POST(req3, { params: Promise.resolve({ id: 'b1' }) });
    expect(res3.status).toBe(503);

    // 4. 예외 발생 (트랜잭션 크래시 유도)
    mocks.innerDb.runTransaction = async () => { throw new Error('Simulated Unexpected Error'); };
    const req4 = new NextRequest('http://localhost/api/hr/filing/batches/b1/file', {
      method: 'POST', body: JSON.stringify({ rrn: { u1: rrn1 } }),
    });
    const res4 = await POST(req4, { params: Promise.resolve({ id: 'b1' }) });
    expect(res4.status).toBe(500);

    // 주민번호 잔존 흔적 종합 단언
    const apiErrorArgs = mocks.apiErrorSpy.mock.calls.map((c) => {
      try { return JSON.stringify(c); } catch { return String(c); }
    });
    const allCaptured = [...captured, ...apiErrorArgs].join('\n');

    expect(allCaptured.includes(rrn1)).toBe(false);
    expect(allCaptured.includes(rrn2)).toBe(false);
    expect(allCaptured.includes(rrnBad1)).toBe(false);
    expect(allCaptured.includes(rrnBad2)).toBe(false);
  });
});
