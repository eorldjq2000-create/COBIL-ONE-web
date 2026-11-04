import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockServices = vi.hoisted(() => ({
  queryYearCloseStatus: vi.fn(),
  startYearClose: vi.fn(),
  executeYearClose: vi.fn(),
  reopenYearClose: vi.fn(),
}));

const mockAuth = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

const mockEntitlement = vi.hoisted(() => ({
  checkModuleEntitlement: vi.fn(),
}));

const mockPermissions = vi.hoisted(() => ({
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockAuth.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: mockEntitlement.checkModuleEntitlement,
}));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mockPermissions.checkViewPermission,
  checkWritePermission: mockPermissions.checkWritePermission,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));
vi.mock('@/services/finance/yearClose', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    queryYearCloseStatus: mockServices.queryYearCloseStatus,
    startYearClose: mockServices.startYearClose,
    executeYearClose: mockServices.executeYearClose,
    reopenYearClose: mockServices.reopenYearClose,
  };
});

import { GET as checklistGet } from './[year]/checklist/route';
import { POST as startPost } from './[year]/start/route';
import { POST as closePost } from './[year]/close/route';
import { POST as reopenPost } from './[year]/reopen/route';

describe('FYC-2: Year Close API Endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_admin',
      userData: { company_code: 'CO1', role: 'admin' },
    });
    mockEntitlement.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockPermissions.checkViewPermission.mockResolvedValue(true);
    mockPermissions.checkWritePermission.mockResolvedValue(true);
  });

  it('GET /checklist: 권한 확인 후 점검표를 정상 반환한다', async () => {
    mockServices.queryYearCloseStatus.mockResolvedValue({
      year: 2026,
      status: 'OPEN',
      checklist: { can_start: true },
    });

    const req = new NextRequest('http://localhost/api/finance/year-close/2026/checklist');
    const res = await checklistGet(req, { params: Promise.resolve({ year: '2026' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.year).toBe(2026);
    expect(data.checklist.can_start).toBe(true);
  });

  it('POST /start: 권한 없는 사용자는 403을 반환한다', async () => {
    mockAuth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_member',
      userData: { company_code: 'CO1', role: 'member' },
    });
    mockPermissions.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/finance/year-close/2026/start', {
      method: 'POST',
    });
    const res = await startPost(req, { params: Promise.resolve({ year: '2026' }) });
    expect(res.status).toBe(403);
  });

  it('POST /close: 멱등키 누락 시 400을 반환한다', async () => {
    const req = new NextRequest('http://localhost/api/finance/year-close/2026/close', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await closePost(req, { params: Promise.resolve({ year: '2026' }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('멱등키');
  });

  it('POST /close: 정상 요청 시 executeYearClose 호출 및 성공을 반환한다', async () => {
    mockServices.executeYearClose.mockResolvedValue({
      success: true,
      year: 2026,
      status: 'CLOSED',
      closing_entry_ids: ['c1'],
      carryforward_entry_id: 'cf1',
      closed_at: '2026-12-31T23:59:59.000Z',
    });

    const req = new NextRequest('http://localhost/api/finance/year-close/2026/close', {
      method: 'POST',
      headers: { 'x-idempotency-key': 'idem_123' },
      body: JSON.stringify({}),
    });
    const res = await closePost(req, { params: Promise.resolve({ year: '2026' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('CLOSED');
  });

  it('POST /reopen: master가 아니면 403을 반환한다', async () => {
    mockAuth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_admin',
      userData: { company_code: 'CO1', role: 'admin' }, // admin != master
    });

    const req = new NextRequest('http://localhost/api/finance/year-close/2026/reopen', {
      method: 'POST',
      body: JSON.stringify({ reason: '정정' }),
    });
    const res = await reopenPost(req, { params: Promise.resolve({ year: '2026' }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('대표(master)만');
  });

  it('POST /reopen: master이고 사유가 있으면 정상 수행된다', async () => {
    mockAuth.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_master',
      userData: { company_code: 'CO1', role: 'master' },
    });
    mockServices.reopenYearClose.mockResolvedValue({
      success: true,
      year: 2026,
      status: 'OPEN',
      reversal_entry_ids: ['rev1', 'rev2'],
    });

    const req = new NextRequest('http://localhost/api/finance/year-close/2026/reopen', {
      method: 'POST',
      body: JSON.stringify({ reason: '기말재고조정 누락' }),
    });
    const res = await reopenPost(req, { params: Promise.resolve({ year: '2026' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('OPEN');
    expect(data.reversal_entry_ids).toHaveLength(2);
  });
});
