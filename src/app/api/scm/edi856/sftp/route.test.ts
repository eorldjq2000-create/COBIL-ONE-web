import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  fetchWithTimeout: vi.fn(),
  generateEdi856AsnText: vi.fn(),
  orderGet: vi.fn(),
  itemsGet: vi.fn(),
  configGet: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('@/lib/scm/edi856', () => ({
  generateEdi856AsnText: mocks.generateEdi856AsnText,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    doc: vi.fn((docPath: string) => {
      if (docPath === 'system_config/global_apis') {
        return { get: mocks.configGet };
      }
      return {
        get: mocks.orderGet,
        collection: vi.fn(() => ({
          get: mocks.itemsGet,
        })),
      };
    }),
  })),
}));

import { POST } from './route';

describe('POST /api/scm/edi856/sftp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_edi',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.generateEdi856AsnText.mockReturnValue('MOCK_EDI_856_CONTENT');
    mocks.orderGet.mockResolvedValue({
      exists: true,
      data: () => ({
        order_number: 'SO-20261004-001',
        ship_date: '2026-10-04',
        carrier_code: 'CJ_LOGIS',
        tracking_number: 'CJ12345678',
        client_code: 'CLIENT_BUYER',
      }),
    });
    mocks.itemsGet.mockResolvedValue({
      docs: [
        {
          id: 'item_1',
          data: () => ({ item_code: 'PART-01', item_name: '부품1', quantity: 10, unit_price: 1500 }),
        },
      ],
    });
    mocks.configGet.mockResolvedValue({
      data: () => ({ edi856_sftp_enabled: false }),
    });
  });

  const postReq = (body: unknown) =>
    new NextRequest('http://localhost/api/scm/edi856/sftp', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('미인증 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(postReq({ orderId: 'ord_1' }));
    expect(res.status).toBe(401);
  });

  it('company_code 누락 시 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_edi', userData: {} });
    const res = await POST(postReq({ orderId: 'ord_1' }));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('회사 코드 정보가 없습니다.');
  });

  it('BUG: 쓰기/전송 권한(canWriteSales) 검사 누락 — 일반 직원도 EDI 856 SFTP 전송 트리거 가능 (scm/edi856/sftp/route.ts)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'viewer_user',
      userData: { company_code: 'COMP_A', role: 'viewer', permissions: {} },
    });
    const res = await POST(postReq({ orderId: 'ord_1' }));
    expect(res.status).toBe(403);
  });

  it('orderId 누락 시 400', async () => {
    const res = await POST(postReq({}));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('orderId가 필요합니다.');
  });

  it('주문이 존재하지 않으면 404', async () => {
    mocks.orderGet.mockResolvedValue({ exists: false });
    const res = await POST(postReq({ orderId: 'non_existent_order' }));
    expect(res.status).toBe(404);
  });

  it('수동 모드(SFTP 비활성): EDI 텍스트 생성 후 반환 200', async () => {
    const res = await POST(postReq({ orderId: 'ord_1' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.mode).toBe('manual');
    expect(body.ediText).toBe('MOCK_EDI_856_CONTENT');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('자동 모드(SFTP 활성): 릴레이 서버로 전송 200', async () => {
    mocks.configGet.mockResolvedValue({
      data: () => ({
        edi856_sftp_enabled: true,
        edi856_sftp_endpoint_url: 'https://relay.cobil.internal/edi856',
      }),
    });
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => 'OK',
    });

    const res = await POST(postReq({ orderId: 'ord_1' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.mode).toBe('auto');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledWith(
      'https://relay.cobil.internal/edi856',
      expect.objectContaining({ method: 'POST' }),
      10000
    );
  });
});
