import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  canIssueParcel: vi.fn(),
  checkParcelRequestLimit: vi.fn(),
  validateOrderBranchPermission: vi.fn(),
  resolveIssue: vi.fn(),
  dbGet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/logistics/parcel/canIssueParcel', () => ({ canIssueParcel: mocks.canIssueParcel }));
vi.mock('@/lib/logistics/parcelRateLimit', () => ({ checkParcelRequestLimit: mocks.checkParcelRequestLimit }));
vi.mock('@/lib/logistics/executeShipment.parts', () => ({ validateOrderBranchPermission: mocks.validateOrderBranchPermission }));
vi.mock('@/services/logistics/parcelResolve', () => ({ resolveIssue: mocks.resolveIssue }));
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

describe('POST /api/logistics/parcel/issues/[issueId]/resolve', () => {
  const validIssueId = 'a'.repeat(64) + '_1';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u1', userData: { company_code: 'CO1', branch: 'br-hq', role: 'admin' },
    });
    mocks.canIssueParcel.mockResolvedValue(true);
    mocks.checkParcelRequestLimit.mockResolvedValue({ ok: true });
    mocks.validateOrderBranchPermission.mockImplementation(() => {});
    mocks.dbGet.mockImplementation((sub: string) => {
      if (sub === 'WaybillIssues') return Promise.resolve({ exists: true, data: () => ({ shipment_id: 'sh1' }) });
      if (sub === 'Shipments') return Promise.resolve({ exists: true, data: () => ({ branch_id: 'br-hq' }) });
      return Promise.resolve({ exists: false });
    });
    mocks.resolveIssue.mockResolvedValue({ status: 200, body: { state: 'ISSUED', tracking_number: '68911112222' } });
  });

  const makeReq = (bodyStr: string = '') =>
    new NextRequest(`http://localhost:3000/api/logistics/parcel/issues/${validIssueId}/resolve`, {
      method: 'POST', body: bodyStr, headers: { 'content-type': 'application/json' },
    });

  it('본문 4KB 초과 시 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await POST(makeReq('x'.repeat(4097)), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(413);
  });

  it('인증 실패 시 401 UNAUTHORIZED', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'No token', status: 401 });
    const res = await POST(makeReq(), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(401);
  });

  it('issueId 형식 불일치 시 404 ISSUE_NOT_FOUND', async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ issueId: 'invalid-id' }) });
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.code).toBe('ISSUE_NOT_FOUND');
  });

  it('지점 권한 불일치 시 403 BRANCH_MISMATCH', async () => {
    mocks.validateOrderBranchPermission.mockImplementation(() => {
      throw Object.assign(new Error('타 지점 권한 없음'), { status: 403, code: 'BRANCH_MISMATCH' });
    });
    const res = await POST(makeReq(), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('BRANCH_MISMATCH');
  });

  it('canIssueParcel false 시 403 PARCEL_FORBIDDEN', async () => {
    mocks.canIssueParcel.mockResolvedValue(false);
    const res = await POST(makeReq(), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('PARCEL_FORBIDDEN');
  });

  it('속도 제한 초과 시 429 및 Retry-After 헤더 반환', async () => {
    mocks.checkParcelRequestLimit.mockResolvedValue({ ok: false, code: 'RATE_LIMITED', retryAfterSec: 45 });
    const res = await POST(makeReq(), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('45');
  });

  it('정상 resolve 시 200 반환', async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.state).toBe('ISSUED');
  });

  it('진행 중(2분 미만)이면 202 IN_PROGRESS 반환', async () => {
    mocks.resolveIssue.mockResolvedValue({ status: 202, body: { state: 'IN_PROGRESS' } });
    const res = await POST(makeReq(), { params: Promise.resolve({ issueId: validIssueId }) });
    expect(res.status).toBe(202);
    const json = await res.json();
    expect(json.state).toBe('IN_PROGRESS');
  });
});
