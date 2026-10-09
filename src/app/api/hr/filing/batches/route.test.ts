import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  guardInsuranceRequest: vi.fn(),
  createBatch: vi.fn(),
  listBatches: vi.fn(),
  eventMarks: vi.fn(),
  getBatch: vi.fn(),
}));

vi.mock('@/app/api/hr/insurance/insuranceGuard', () => ({
  guardInsuranceRequest: mocks.guardInsuranceRequest,
}));
vi.mock('@/services/hr/filing/batchCreate', () => ({
  createBatch: mocks.createBatch,
}));
vi.mock('@/services/hr/filing/batchRead', () => ({
  listBatches: mocks.listBatches,
  eventMarks: mocks.eventMarks,
  getBatch: mocks.getBatch,
}));
vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {},
}));

import { POST, GET as GET_BATCHES } from './route';
import { GET as GET_BATCH_BY_ID } from './[id]/route';
import { GET as GET_FORMS } from '../forms/route';

describe('/api/hr/filing routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guardInsuranceRequest.mockResolvedValue({
      success: true,
      context: { uid: 'u_admin', company_code: 'COMP_A', userData: { role: 'admin' } },
    });
  });

  it('POST /batches: Idempotency-Key 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost/api/hr/filing/batches', {
      method: 'POST',
      body: JSON.stringify({ kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('MISSING_IDEMPOTENCY_KEY');
    expect(mocks.createBatch).not.toHaveBeenCalled();
  });

  it('POST /batches: 정상 생성 시 createBatch 호출 및 201 반환', async () => {
    mocks.createBatch.mockResolvedValue({
      status: 201,
      data: { batch_id: 'b_123', form_id: 'COMWEL_ACQ_2026', lines: [] },
    });
    const req = new NextRequest('http://localhost/api/hr/filing/batches', {
      method: 'POST',
      headers: { 'idempotency-key': 'IDEM_001', 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.batch_id).toBe('b_123');
  });

  it('POST /batches: 에러 발생 시 {error, code} 형식의 응답 반환', async () => {
    mocks.createBatch.mockResolvedValue({
      status: 409,
      error: '이미 다른 신고 묶음에 포함된 대상입니다.',
      code: 'TARGET_IN_BATCH',
      batch_id: 'b_exist',
    });
    const req = new NextRequest('http://localhost/api/hr/filing/batches', {
      method: 'POST',
      headers: { 'idempotency-key': 'IDEM_001', 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'ACQ', agency: 'COMWEL', event_ids: ['evt_1'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('TARGET_IN_BATCH');
    expect(json.batch_id).toBe('b_exist');
  });

  it('GET /batches: event_marks 파라미터 유무에 따라 분기', async () => {
    mocks.listBatches.mockResolvedValue({ status: 200, data: { items: [], total: 0 } });
    const reqList = new NextRequest('http://localhost/api/hr/filing/batches');
    const resList = await GET_BATCHES(reqList);
    expect(resList.status).toBe(200);
    expect(mocks.listBatches).toHaveBeenCalled();

    mocks.eventMarks.mockResolvedValue({ status: 200, data: [{ event_id: 'e1' }] });
    const reqMarks = new NextRequest('http://localhost/api/hr/filing/batches?event_marks=e1,e2');
    const resMarks = await GET_BATCHES(reqMarks);
    expect(resMarks.status).toBe(200);
    const json = await resMarks.json();
    expect(json.event_marks).toHaveLength(1);
    expect(mocks.eventMarks).toHaveBeenCalledWith(expect.anything(), expect.anything(), ['e1', 'e2']);
  });

  it('GET /batches/[id]: 상세 조회 및 404', async () => {
    mocks.getBatch.mockResolvedValue({ status: 200, data: { id: 'b_1', kind: 'ACQ' } });
    const req1 = new NextRequest('http://localhost/api/hr/filing/batches/b_1');
    const res1 = await GET_BATCH_BY_ID(req1, { params: Promise.resolve({ id: 'b_1' }) });
    expect(res1.status).toBe(200);

    mocks.getBatch.mockResolvedValue({ status: 404, error: '찾을 수 없음', code: 'BATCH_NOT_FOUND' });
    const req2 = new NextRequest('http://localhost/api/hr/filing/batches/b_none');
    const res2 = await GET_BATCH_BY_ID(req2, { params: Promise.resolve({ id: 'b_none' }) });
    expect(res2.status).toBe(404);
  });

  it('GET /forms: 서식 조회 및 연도 범위 밖 409', async () => {
    const req2026 = new NextRequest('http://localhost/api/hr/filing/forms?kind=ACQ&agency=COMWEL&year=2026');
    const res2026 = await GET_FORMS(req2026);
    expect(res2026.status).toBe(200);
    const json2026 = await res2026.json();
    expect(json2026.form_id).toBe('COMWEL_ACQ_2026');

    const req2027 = new NextRequest('http://localhost/api/hr/filing/forms?kind=ACQ&agency=COMWEL&year=2027');
    const res2027 = await GET_FORMS(req2027);
    expect(res2027.status).toBe(409);
    const json2027 = await res2027.json();
    expect(json2027.code).toBe('FORM_NOT_AVAILABLE');
  });
});
