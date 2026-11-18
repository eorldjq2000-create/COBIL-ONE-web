import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  portalFetch,
  portalLogin,
  portalLogout,
  portalChangePassword,
  fetchPortalMe,
  fetchPortalSummary,
  fetchPortalOrders,
  fetchPortalOrderDetail,
  fetchPortalShipments,
  fetchPortalDeliveryNote,
  fetchPortalInvoices,
  fetchPortalLedger,
  patchPortalMe,
  PortalApiClientError,
} from './portalApi';
import { changePassword, getAccessToken } from '@/lib/v2/auth';

vi.mock('@/lib/v2/auth', () => ({
  changePassword: vi.fn().mockResolvedValue(undefined),
  getAccessToken: vi.fn().mockResolvedValue(null),
}));

describe('portalApi client helper', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('portalLogin은 POST /api/portal/auth/login을 올바른 바디로 호출한다', async () => {
    const mockRes = { custom_token: 'custom-tok-123', status: 'ACTIVE' };
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockRes,
    } as Response);

    const result = await portalLogin({ email: 'test@example.com', password: 'password123' });
    expect(result).toEqual(mockRes);
    expect(fetchSpy).toHaveBeenCalledWith('/api/portal/auth/login', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'test@example.com', password: 'password123' }),
    }));
  });

  it('인증 토큰이 있을 때 Authorization 헤더를 자동으로 추가한다', async () => {
    vi.mocked(getAccessToken).mockResolvedValueOnce('valid-id-token');

    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ in_progress_orders: 2, shipments_this_month: 3, receivable_balance: 1000, as_of: '2026-11-04' }),
    } as Response);

    await fetchPortalSummary();
    expect(fetchSpy).toHaveBeenCalled();
    const calledHeaders = fetchSpy.mock.calls[0][1]?.headers as Headers;
    expect(calledHeaders.get('Authorization')).toBe('Bearer valid-id-token');
  });

  it('getAccessToken 오류 시 Authorization 헤더 없이 요청한다', async () => {
    vi.mocked(getAccessToken).mockRejectedValueOnce(new Error('boom'));
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ in_progress_orders: 0, shipments_this_month: 0, receivable_balance: 0 }),
    } as Response);

    await fetchPortalSummary();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const calledHeaders = fetchSpy.mock.calls[0][1]?.headers as Headers;
    expect(calledHeaders.get('Authorization')).toBeNull();
  });

  it('fetchPortalOrders(2)는 올바른 limit/offset을 호출하고 total을 반환한다', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ rows: [], total: 41 }),
    } as Response);

    const res = await fetchPortalOrders(2);
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/orders?limit=20&offset=40', expect.anything());
    expect(res.total).toBe(41);
  });

  it('서버가 400/401/403/429 등 오류 응답을 주면 PortalApiClientError를 던진다', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ code: 'INVALID_CREDENTIALS', error: 'INVALID_CREDENTIALS' }),
    } as Response);

    await expect(portalLogin({ email: 'wrong@example.com', password: 'bad' }))
      .rejects.toThrow(PortalApiClientError);

    try {
      await portalLogin({ email: 'wrong@example.com', password: 'bad' });
    } catch (err) {
      const apiErr = err as PortalApiClientError;
      expect(apiErr.status).toBe(401);
      expect(apiErr.code).toBe('INVALID_CREDENTIALS');
      expect(apiErr.userMessage).toBe('이메일 또는 비밀번호가 올바르지 않습니다.');
    }
  });

  it('기타 포털 API 헬퍼 함수들이 지정된 엔드포인트를 호출한다', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    } as Response);

    await portalLogout();
    expect(fetchSpy).toHaveBeenCalledWith('/api/portal/auth/logout', expect.anything());

    const pwdRes = await portalChangePassword({ current_password: 'old', new_password: 'new' });
    expect(pwdRes).toEqual({ ok: true });
    expect(changePassword).toHaveBeenCalledWith('old', 'new');
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/portal/auth/password', expect.anything());

    await fetchPortalMe();
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/me', expect.anything());

    await patchPortalMe({ name: '홍길동' }, 'idem-me-1');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v2/portal/me',
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({ 'Idempotency-Key': 'idem-me-1' }),
      })
    );

    await fetchPortalOrders(1);
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/orders?limit=20&offset=20', expect.anything());

    await fetchPortalOrderDetail('ord123');
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/orders/ord123', expect.anything());

    await fetchPortalShipments(2);
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/shipments?limit=20&offset=40', expect.anything());

    await fetchPortalDeliveryNote('shp123');
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/shipments/shp123/delivery-note', expect.anything());

    await fetchPortalInvoices();
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/invoices', expect.anything());

    await fetchPortalLedger('2026-01-01', '2026-03-31');
    expect(fetchSpy).toHaveBeenCalledWith('/api/v2/portal/ledger?from=2026-01-01&to=2026-03-31', expect.anything());
  });
});
