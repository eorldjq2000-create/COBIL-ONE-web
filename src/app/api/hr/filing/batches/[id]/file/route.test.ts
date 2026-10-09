import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  guardInsuranceRequest: vi.fn(),
  writeEvent: vi.fn(),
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

import { POST } from './route';

function setupDb(store: Map<string, any>) {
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
      update: (ref: any, d: any) => { store.set(ref.path, { ...store.get(ref.path), ...d }); },
    }),
  };
}

describe('POST /api/hr/filing/batches/[id]/file', () => {
  let store: Map<string, any>;
  beforeEach(() => {
    store = new Map();
    mocks.innerDb = setupDb(store);
    mocks.writeEvent.mockReset().mockResolvedValue(undefined);
    mocks.guardInsuranceRequest.mockReset().mockResolvedValue({
      success: true,
      context: { uid: 'u_admin', company_code: 'COMP_A', userData: { role: 'admin' } },
    });
  });

  it('fails if guard rejects', async () => {
    mocks.guardInsuranceRequest.mockResolvedValueOnce({
      success: false,
      response: new Response(JSON.stringify({ error: 'Auth Fail' }), { status: 401 }),
    });
    const req = new NextRequest('http://localhost/api/hr/filing/batches/b1/file', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ id: 'b1' }) });
    expect(res.status).toBe(401);
  });

  it('returns 404 when batch is not found', async () => {
    const req = new NextRequest('http://localhost/api/hr/filing/batches/none/file', { method: 'POST', body: '{}' });
    const res = await POST(req, { params: Promise.resolve({ id: 'none' }) });
    expect(res.status).toBe(404);
  });

  it('returns 413 when body exceeds 64KB', async () => {
    store.set('Companies/COMP_A/FilingBatches/b1', { id: 'b1', form_id: 'COMWEL_ACQ_2026', status: 'DRAFT', lines: [] });
    const bigString = 'x'.repeat(70000);
    const req = new NextRequest('http://localhost/api/hr/filing/batches/b1/file', { method: 'POST', body: bigString });
    const res = await POST(req, { params: Promise.resolve({ id: 'b1' }) });
    expect(res.status).toBe(413);
  });

  it('returns 403 when withholding statement is requested without payroll permission', async () => {
    mocks.guardInsuranceRequest.mockResolvedValueOnce({
      success: true,
      context: { uid: 'u_staff', company_code: 'COMP_A', userData: { role: 'member' } },
    });
    store.set('Companies/COMP_A/FilingBatches/b_wh', { id: 'b_wh', form_id: 'NTS_WITHHOLDING_2026', kind: 'WITHHOLDING_STATEMENT', status: 'DRAFT', lines: [] });
    const req = new NextRequest('http://localhost/api/hr/filing/batches/b_wh/file', { method: 'POST', body: JSON.stringify({ rrn: {} }) });
    const res = await POST(req, { params: Promise.resolve({ id: 'b_wh' }) });
    expect(res.status).toBe(403);
  });

  it('generates file and returns proper response headers on success', async () => {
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

    const body = JSON.stringify({ rrn: { u1: '900101-1234567' } });
    const req = new NextRequest('http://localhost/api/hr/filing/batches/b1/file', { method: 'POST', body });
    const res = await POST(req, { params: Promise.resolve({ id: 'b1' }) });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('openxmlformats');
    expect(res.headers.get('Content-Disposition')).toContain('attachment');
    expect(res.headers.get('Cache-Control')).toBe('no-store, private');
    expect(res.headers.get('X-Filing-Unverified')).toBe('1');
    expect(mocks.writeEvent).toHaveBeenCalledTimes(1);
  });

  it('handles 3 concurrent requests and writes 3 download audit events', async () => {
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

    const body = JSON.stringify({ rrn: { u1: '900101-1234567' } });
    const reqs = [1, 2, 3].map(() => new NextRequest('http://localhost/api/hr/filing/batches/b1/file', { method: 'POST', body }));
    const responses = await Promise.all(reqs.map((r) => POST(r, { params: Promise.resolve({ id: 'b1' }) })));

    for (const r of responses) {
      expect(r.status).toBe(200);
    }
    expect(mocks.writeEvent).toHaveBeenCalledTimes(3);
  });
});
