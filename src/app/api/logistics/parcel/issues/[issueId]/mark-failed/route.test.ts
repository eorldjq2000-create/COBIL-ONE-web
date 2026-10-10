import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  validateOrderBranchPermission: vi.fn(),
  markIssueFailed: vi.fn(),
  dbGet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/logistics/executeShipment.parts', () => ({ validateOrderBranchPermission: mocks.validateOrderBranchPermission }));
vi.mock('@/services/logistics/parcelMarkFailed', () => ({ markIssueFailed: mocks.markIssueFailed }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: () => ({
      doc: () => ({
        collection: (sub: string) => ({
          doc: (id: string) => ({
            get: () => mocks.dbGet(sub, id),
          }),
        }),
      }),
    }),
  },
}));

import { POST } from './route';

describe('POST /api/logistics/parcel/issues/[issueId]/mark-failed', () => {
  const validIssueId = 'b'.repeat(64) + '_1';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'm1', userData: { company_code: 'CO1', branch: 'br-hq', role: 'master' },
    });
    mocks.validateOrderBranchPermission.mockImplementation(() => {});
    mocks.dbGet.mockImplementation((sub: string) => {
      if (sub === 'WaybillIssues') return Promise.resolve({ exists: true, data: () => ({ shipment_id: 'sh1' }) });
      if (sub === 'Shipments') return Promise.resolve({ exists: true, data: () => ({ branch_id: 'br-hq' }) });
      return Promise.resolve({ exists: false });
    });
    mocks.markIssueFailed.mockResolvedValue({ status: 200, body: { state: 'FAILED' } });
  });

  const makeReq = (bodyObj: any, rawOverride?: string) =>
    new NextRequest(`http://localhost:3000/api/logistics/parcel/issues/${validIssueId}/mark-failed`, {
      method: 'POST',
      body: rawOverride !== undefined ? rawOverride : JSON.stringify(bodyObj),
      headers: { 'content-type': 'application/json' },
    });

  it('본문 4KB 초과 시 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await POST(makeReq(null, 'x'.repeat(4097)), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(413);
  });

  it('인증 실패 시 401 UNAUTHORIZED', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'No token', status: 401 });
    const res = await POST(makeReq({ reason: '정상 사유 입력' }), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(401);
  });

  it('issueId 형식 불일치 시 404 ISSUE_NOT_FOUND', async () => {
    const res = await POST(makeReq({ reason: '정상 사유 입력' }), { params: Promise.resolve({ issueId: 'bad_id' }) });
    expect(res.status).toBe(404);
  });

  it('사유 4자 또는 201자이거나 모르는 키 있으면 400 INVALID_INPUT', async () => {
    const r1 = await POST(makeReq({ reason: '사유' }), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(r1.status).toBe(400);

    const r2 = await POST(makeReq({ reason: 'a'.repeat(201) }), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(r2.status).toBe(400);

    const r3 = await POST(makeReq({ reason: '정상 사유 입력', unknown_key: true }), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(r3.status).toBe(400);
  });

  it('지점 권한 불일치 시 403 BRANCH_MISMATCH', async () => {
    mocks.validateOrderBranchPermission.mockImplementation(() => {
      throw Object.assign(new Error('타 지점 권한 없음'), { status: 403, code: 'BRANCH_MISMATCH' });
    });
    const res = await POST(makeReq({ reason: '정상 사유 입력' }), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(403);
  });

  it('정상 실패 처리 시 200 반환', async () => {
    const res = await POST(makeReq({ reason: '정상 관리자 사유 입력' }), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.state).toBe('FAILED');
  });
});
