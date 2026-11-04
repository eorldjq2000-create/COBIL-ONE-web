import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const updateMock = vi.fn().mockResolvedValue({});
  const docMock = vi.fn(() => ({ update: updateMock }));
  const collectionMock = vi.fn(() => ({ doc: docMock }));
  const adminDb = { collection: collectionMock };
  const verifyUser = vi.fn();

  return { updateMock, docMock, collectionMock, adminDb, verifyUser };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.adminDb }));

import { POST } from './route';

const makeReq = (body: any) =>
  new NextRequest('http://localhost/api/settings/auto-report', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/settings/auto-report', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-admin',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
  });

  it('미인증 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq({ auto_ai_report_enabled: true }));
    expect(res.status).toBe(401);
    expect(mocks.updateMock).toHaveBeenCalledTimes(0);
  });

  it('company_code 누락 시 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-no-comp',
      userData: { company_code: '', role: 'admin' },
    });
    const res = await POST(makeReq({ auto_ai_report_enabled: true }));
    expect(res.status).toBe(400);
    expect(mocks.updateMock).toHaveBeenCalledTimes(0);
  });

  it('일반 직원은 403 FORBIDDEN 반환 및 DB 수정 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-staff',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    const res = await POST(makeReq({ auto_ai_report_enabled: true }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe('FORBIDDEN');
    expect(mocks.updateMock).toHaveBeenCalledTimes(0);
  });

  it('boolean 아닌 payload는 400 반환', async () => {
    const res1 = await POST(makeReq({ auto_ai_report_enabled: 'true' }));
    expect(res1.status).toBe(400);

    const res2 = await POST(makeReq({ auto_ai_report_enabled: null }));
    expect(res2.status).toBe(400);

    const res3 = await POST(makeReq({}));
    expect(res3.status).toBe(400);
    expect(mocks.updateMock).toHaveBeenCalledTimes(0);
  });

  it('admin 권한 사용자 200 성공 및 DB 업데이트', async () => {
    const res = await POST(makeReq({ auto_ai_report_enabled: true }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mocks.collectionMock).toHaveBeenCalledWith('Companies');
    expect(mocks.docMock).toHaveBeenCalledWith('COMP_A');
    expect(mocks.updateMock).toHaveBeenCalledWith({ auto_ai_report_enabled: true });
  });

  it('master 권한 사용자 200 성공 및 DB 업데이트', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-master',
      userData: { company_code: 'COMP_A', role: 'master' },
    });
    const res = await POST(makeReq({ auto_ai_report_enabled: false }));
    expect(res.status).toBe(200);
    expect(mocks.updateMock).toHaveBeenCalledWith({ auto_ai_report_enabled: false });
  });
});
