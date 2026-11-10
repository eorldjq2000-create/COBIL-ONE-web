import { describe, it, expect, vi, beforeEach } from 'vitest';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/apiClient';
import { confirmChargeToast } from './confirmChargeToast';
import { runTrackingRefresh } from './runTrackingRefresh';

vi.mock('@/lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}));
vi.mock('./confirmChargeToast', () => ({ confirmChargeToast: vi.fn() }));

describe('runTrackingRefresh', () => {
  const dummyT = (key: string) => key;
  const validUsage = {
    view: 'full',
    current_month: '202610',
    month: '202610',
    features: {
      parcel_tracking: { count: 10, included: 10, coins_per_extra: 5, charging: true, paid_lookups: 0, paid_coins: 0 },
    },
  };

  const mockApi = (usageJson: any, postRes: any, usageThrows = false) => {
    vi.mocked(apiFetch).mockImplementation(async (url: string) => {
      if (url === '/api/v2/usage/monthly') {
        if (usageThrows) throw new Error('Usage network error');
        return { ok: usageJson?.status !== 403, status: usageJson?.status ?? 200, json: async () => usageJson } as any;
      }
      return { ok: postRes.ok ?? true, status: postRes.status ?? 200, json: async () => postRes.body } as any;
    });
  };

  beforeEach(() => { vi.clearAllMocks(); });

  it('1. usage OK, k=0 -> 1 POST, 0 confirm toast, success toast', async () => {
    const usage = { ...validUsage, features: { parcel_tracking: { ...validUsage.features.parcel_tracking, count: 5 } } };
    mockApi(usage, { body: { success: true, mode: 'api', waybills: [{ tracking_no: '123' }], charged_coins: 0 } });
    const res = await runTrackingRefresh({ shipmentId: 's1', waybills: [{ tracked_month: '2026-10' }], t: dummyT });
    expect(confirmChargeToast).not.toHaveBeenCalled();
    expect(res.status).toBe('DONE');
    expect(res.waybills).toEqual([{ tracking_no: '123' }]);
    expect(toast.success).toHaveBeenCalledWith('추적 상태가 갱신되었습니다.');
  });

  it('2. k>0 and user rejects confirmation -> 0 POST, CANCELLED', async () => {
    mockApi(validUsage, { body: {} });
    vi.mocked(confirmChargeToast).mockResolvedValue(false);
    const res = await runTrackingRefresh({ shipmentId: 's1', waybills: [{ tracked_month: '2026-09' }], t: dummyT });
    expect(confirmChargeToast).toHaveBeenCalledWith(5, dummyT);
    expect(res.status).toBe('CANCELLED');
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it('3. k>0 and user accepts confirmation -> 1 POST', async () => {
    mockApi(validUsage, { body: { success: true, mode: 'api', charged_coins: 5 } });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    const res = await runTrackingRefresh({ shipmentId: 's1', waybills: [{ tracked_month: '2026-09' }], t: dummyT });
    expect(confirmChargeToast).toHaveBeenCalledWith(5, dummyT);
    expect(res.status).toBe('DONE');
    expect(apiFetch).toHaveBeenCalledWith('/api/v2/shipments/s1/tracking-refresh', {
      method: 'POST',
      headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    });
  });

  it('4. usage 403 / 5. reject / 6. exception / 7. invalid body', async () => {
    // 4. usage 403 + accept -> 1 POST
    mockApi({ status: 403 }, { body: { success: true, mode: 'api', charged_coins: 0 } });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    let res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(confirmChargeToast).toHaveBeenCalledWith(null, dummyT, '요금 확인에 실패했습니다. 계속하면 요금이 부과될 수 있습니다');
    expect(res.status).toBe('DONE');
    expect(apiFetch).toHaveBeenCalledTimes(2);

    // 5. usage 403 + reject -> 0 POST, CANCELLED
    vi.clearAllMocks();
    mockApi({ status: 403 }, { body: {} });
    vi.mocked(confirmChargeToast).mockResolvedValue(false);
    res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(res.status).toBe('CANCELLED');
    expect(apiFetch).toHaveBeenCalledTimes(1);

    // 6. usage exception -> warning confirm toast, 1 POST
    vi.clearAllMocks();
    mockApi(null, { body: { success: true, mode: 'api' } }, true);
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(res.status).toBe('DONE');

    // 7. invalid body -> warning confirm toast, 1 POST
    vi.clearAllMocks();
    mockApi({ invalid: true }, { body: { success: true, mode: 'api' } });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(res.status).toBe('DONE');
  });

  it('8. POST 200 charged_coins: 5 -> success toast includes 5', async () => {
    mockApi(validUsage, { body: { success: true, mode: 'api', charged_coins: 5 } });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(toast.success).toHaveBeenCalledWith('추적 상태가 갱신되었습니다. 5코인이 차감되었습니다.');
  });

  it('9. POST 200 charged_coins: 0 or missing -> default success toast', async () => {
    mockApi(validUsage, { body: { success: true, mode: 'api' } });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(toast.success).toHaveBeenCalledWith('추적 상태가 갱신되었습니다.');
  });

  it('10. POST 402 INSUFFICIENT_COINS -> error toast from issueErrorText, FAILED', async () => {
    mockApi(validUsage, { ok: false, status: 402, body: { code: 'INSUFFICIENT_COINS' } });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    const res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(res.status).toBe('FAILED');
    expect(toast.error).toHaveBeenCalledWith('코인이 부족합니다.');
  });

  it('11. POST 200 mode: manual -> toast.info, MANUAL, waybills null', async () => {
    mockApi(validUsage, { body: { mode: 'manual' } });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    const res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(res.status).toBe('MANUAL');
    expect(res.waybills).toBeNull();
    expect(toast.info).toHaveBeenCalledWith('택배사 연동이 꺼져 있습니다. 번호만 관리됩니다.');
  });

  it('12. POST fetch throws exception -> toast.error, FAILED', async () => {
    vi.mocked(apiFetch).mockImplementation(async (url: string) => {
      if (url === '/api/v2/usage/monthly') return { ok: true, status: 200, json: async () => validUsage } as any;
      throw new Error('Connection reset');
    });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    const res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(res.status).toBe('FAILED');
    expect(toast.error).toHaveBeenCalledWith('추적 갱신에 실패했습니다.');
  });

  it('13. POST response is not JSON -> ok? DONE : FAILED', async () => {
    vi.mocked(apiFetch).mockImplementation(async (url: string) => {
      if (url === '/api/v2/usage/monthly') return { ok: true, status: 200, json: async () => validUsage } as any;
      return { ok: true, status: 200, json: async () => { throw new Error('Not JSON'); } } as any;
    });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    const res = await runTrackingRefresh({ shipmentId: 's1', waybills: [], t: dummyT });
    expect(res.status).toBe('DONE');
    expect(res.waybills).toBeNull();
  });

  it('14. newly tracked calculation: 1 of 2 is this month -> newlyTracked=1 -> k=5', async () => {
    mockApi(validUsage, { body: {} });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    await runTrackingRefresh({
      shipmentId: 's1',
      waybills: [{ tracked_month: '2026-10' }, { tracked_month: '2026-09' }],
      t: dummyT,
    });
    expect(confirmChargeToast).toHaveBeenCalledWith(5, dummyT);
  });

  it('15. shipmentId is preserved in POST URL without mixing other ids', async () => {
    mockApi(validUsage, { body: {} });
    vi.mocked(confirmChargeToast).mockResolvedValue(true);
    await runTrackingRefresh({ shipmentId: 'ship_unique_987', waybills: [], t: dummyT });
    expect(apiFetch).toHaveBeenCalledWith('/api/v2/shipments/ship_unique_987/tracking-refresh', {
      method: 'POST',
      headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
    });
  });
});
