import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  previewAsn: vi.fn(),
  generateAsn: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
  checkViewPermission: vi.fn(),
}));
vi.mock('@/services/scm/edi/outboundService', () => ({
  previewAsn: mocks.previewAsn,
  generateAsn: mocks.generateAsn,
}));

import { POST as outboundPost } from './route';
import { POST as previewPost } from './preview/route';

describe('SCM EDI Outbound fail-closed permissions (§2-13, E-12)', () => {
  const IDEM_KEY = '11111111-1111-4111-8111-111111111111';
  let dbMock: { runTransaction: ReturnType<typeof vi.fn>; collection: ReturnType<typeof vi.fn>; doc: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    dbMock = {
      runTransaction: vi.fn(),
      collection: vi.fn(),
      doc: vi.fn(),
    };
    mocks.getAdminDb.mockReturnValue(dbMock);
    mocks.generateAsn.mockResolvedValue({ success: true, doc_id: 'DOC-1' });
    mocks.previewAsn.mockResolvedValue({ ok: true, preview: 'PREVIEW' });
  });

  const createReq = (url: string, body?: unknown, headers?: Record<string, string>) =>
    new NextRequest(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(headers || {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  const createOutboundReq = (body: unknown = { shipment_id: 'SH-1', plan_hash: 'h' }, idemKey: string | null = IDEM_KEY) => {
    const headers: Record<string, string> = {};
    if (idemKey) headers['Idempotency-Key'] = idemKey;
    return createReq('http://localhost:3000/api/scm/edi/outbound', body, headers);
  };

  it('사용자 staff + checkWritePermission reject 시 403 반환 및 generateAsn/DB쓰기 0 (preview 포함)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockRejectedValue(new Error('Firestore permission lookup failure'));

    const resOutbound = await outboundPost(createOutboundReq());
    expect(resOutbound.status).toBe(403);
    const bodyOutbound = await resOutbound.json();
    expect(bodyOutbound.code).toBe('EDI_FORBIDDEN');
    expect(mocks.generateAsn).toHaveBeenCalledTimes(0);
    expect(dbMock.runTransaction).toHaveBeenCalledTimes(0);
    expect(dbMock.collection).toHaveBeenCalledTimes(0);

    const resPreview = await previewPost(
      createReq('http://localhost:3000/api/scm/edi/outbound/preview', { shipment_id: 'SH-1' })
    );
    expect(resPreview.status).toBe(403);
    const bodyPreview = await resPreview.json();
    expect(bodyPreview.code).toBe('EDI_FORBIDDEN');
    expect(mocks.previewAsn).toHaveBeenCalledTimes(0);
  });

  it('두 권한(canManageWarehouse, canWriteSales) 모두 false 시 403 반환 및 generateAsn 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await outboundPost(createOutboundReq());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('EDI_FORBIDDEN');
    expect(mocks.generateAsn).toHaveBeenCalledTimes(0);
  });

  it('canWriteSales 만 true 시 201 성공 및 generateAsn 1회 호출 (shipmentId: SH-1)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockImplementation((_uid: string, _cc: string, key: string) =>
      Promise.resolve(key === 'canWriteSales')
    );

    const res = await outboundPost(createOutboundReq({ shipment_id: 'SH-1', plan_hash: 'h' }));
    expect(res.status).toBe(201);
    expect(mocks.generateAsn).toHaveBeenCalledTimes(1);
    expect(mocks.generateAsn.mock.calls[0][2]).toEqual({ shipmentId: 'SH-1', plan_hash: 'h' });
  });

  it('canManageWarehouse 만 true 시 201 성공', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockImplementation((_uid: string, _cc: string, key: string) =>
      Promise.resolve(key === 'canManageWarehouse')
    );

    const res = await outboundPost(createOutboundReq());
    expect(res.status).toBe(201);
    expect(mocks.generateAsn).toHaveBeenCalledTimes(1);
  });

  it('verifyUser 미인증 401 반환 및 generateAsn 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });

    const res = await outboundPost(createOutboundReq());
    expect(res.status).toBe(401);
    expect(mocks.generateAsn).toHaveBeenCalledTimes(0);
  });

  it('is_approved false 사용자 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'staff', is_approved: false },
    });

    const res = await outboundPost(createOutboundReq());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('EDI_FORBIDDEN');
    expect(mocks.generateAsn).toHaveBeenCalledTimes(0);
  });

  it('role viewer 사용자 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'viewer' },
    });

    const res = await outboundPost(createOutboundReq());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('EDI_FORBIDDEN');
    expect(mocks.generateAsn).toHaveBeenCalledTimes(0);
  });

  it('Idempotency-Key 누락 시 400 반환 및 checkWritePermission 호출 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });

    const res = await outboundPost(createOutboundReq({ shipment_id: 'SH-1', plan_hash: 'h' }, null));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(mocks.checkWritePermission).toHaveBeenCalledTimes(0);
  });
});
