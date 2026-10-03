import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

import { GET, POST, PATCH } from './route';

const makeReq = (url: string, method: string, body?: unknown) =>
  new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('QMS Specs API Route', () => {
  let mockTx: { get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  let mockSpecsColl: { doc: ReturnType<typeof vi.fn>; where: ReturnType<typeof vi.fn>; limit: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = { get: vi.fn(), set: vi.fn(), update: vi.fn() };
    mockSpecsColl = {
      doc: vi.fn().mockReturnValue({ id: 'SPEC-NEW', get: vi.fn(), update: vi.fn() }),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue(mockSpecsColl),
        }),
      }),
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-1', role: 'admin', uid: 'user-1', user_name: 'Admin' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const validBody = {
    item_key: 'SKU-001',
    item_name: '센서 모듈',
    inspection_type: 'INCOMING',
    aql_level: 'II',
    aql_value: 2.5,
    items: [
      { item_no: 1, name: '길이', type: 'NUMERIC', lower: 9.5, upper: 10.5, critical: false },
      { item_no: 2, name: '외관', type: 'PASS_FAIL', critical: true },
    ],
  };

  it('항목 유효성 실패 시 400 에러 및 쓰기 0회', async () => {
    const res = await POST(makeReq('http://localhost:3000/api/qms/specs', 'POST', {
      ...validBody,
      items: [],
    }));
    expect(res.status).toBe(400);
    expect(mockTx.set).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
  });

  it('기존 활성 기준서가 없으면 v1 생성 201', async () => {
    mockTx.get.mockResolvedValue({ docs: [] });
    const res = await POST(makeReq('http://localhost:3000/api/qms/specs', 'POST', validBody));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.version).toBe(1);
    expect(mockTx.set).toHaveBeenCalledTimes(1);
  });

  it('활성본이 있는데 supersedes 없으면 409 SPEC_ALREADY_EXISTS', async () => {
    mockTx.get.mockResolvedValue({
      docs: [{ id: 'SPEC-V1', data: () => ({ active: true, inspection_type: 'INCOMING', version: 1 }) }],
    });
    const res = await POST(makeReq('http://localhost:3000/api/qms/specs', 'POST', validBody));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('SPEC_ALREADY_EXISTS');
    expect(mockTx.set).not.toHaveBeenCalled();
  });

  it('supersedes 가 현재 활성본과 다르면 409 SPEC_SUPERSEDED', async () => {
    mockTx.get.mockResolvedValue({
      docs: [{ id: 'SPEC-V1', data: () => ({ active: true, inspection_type: 'INCOMING', version: 1 }) }],
    });
    const res = await POST(makeReq('http://localhost:3000/api/qms/specs', 'POST', {
      ...validBody,
      supersedes: 'SPEC-OLD',
    }));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('SPEC_SUPERSEDED');
    expect(mockTx.set).not.toHaveBeenCalled();
  });

  it('동일 품목에 활성 규격이 2건 이상이면 409 MULTIPLE_ACTIVE_SPECS', async () => {
    mockTx.get.mockResolvedValue({
      docs: [
        { id: 'SPEC-1', data: () => ({ active: true, inspection_type: 'INCOMING' }) },
        { id: 'SPEC-2', data: () => ({ active: true, inspection_type: 'INCOMING' }) },
      ],
    });
    const res = await POST(makeReq('http://localhost:3000/api/qms/specs', 'POST', validBody));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('MULTIPLE_ACTIVE_SPECS');
    expect(mockTx.set).not.toHaveBeenCalled();
  });

  it('정상 supersedes 시 이전 본 비활성화 + 새 버전(v2) 등록 201', async () => {
    const v1Ref = { id: 'SPEC-V1' };
    mockTx.get.mockResolvedValue({
      docs: [{ id: 'SPEC-V1', ref: v1Ref, data: () => ({ active: true, inspection_type: 'INCOMING', version: 1 }) }],
    });
    const res = await POST(makeReq('http://localhost:3000/api/qms/specs', 'POST', {
      ...validBody,
      supersedes: 'SPEC-V1',
      change_note: '공차 축소',
    }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.version).toBe(2);
    expect(mockTx.update).toHaveBeenCalledWith(v1Ref, expect.objectContaining({ active: false }));
    expect(mockTx.set).toHaveBeenCalledTimes(1);
  });

  it('PATCH 비활성화: 이미 비활성화되어 있으면 200 idempotent', async () => {
    const docUpdateMock = vi.fn();
    mockSpecsColl.doc.mockReturnValue({
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ active: false }) }),
      update: docUpdateMock,
    });
    const res = await PATCH(makeReq('http://localhost:3000/api/qms/specs', 'PATCH', {
      specId: 'SPEC-1',
      active: false,
    }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.idempotent).toBe(true);
    expect(docUpdateMock).not.toHaveBeenCalled();
  });
});
