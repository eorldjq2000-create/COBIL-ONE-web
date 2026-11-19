import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Fetch: vi.fn() }));

import { v2Fetch } from '@/lib/v2/client';
import { requestClosePO } from './usePurchaseOrders.parts';

// PGR122: 잔량 마감 요청이 row_version 을 빼먹어 서버 OrderCloseSchema(strict, row_version 필수)에 항상 400 으로 막혔다.
describe('PGR122 발주 잔량 마감 요청 본문', () => {
  beforeEach(() => {
    vi.mocked(v2Fetch).mockReset();
  });

  it('close 요청 본문에 발주의 row_version 과 사유를 담는다', async () => {
    vi.mocked(v2Fetch).mockResolvedValue({ ok: true } as any);
    const ok = await requestClosePO(vi.fn(), 'po-1', '잔량 없음', 7, 'idem-1');
    expect(ok).toBe(true);
    expect(v2Fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(v2Fetch).mock.calls[0] as unknown as [string, { body: string; headers: unknown }];
    expect(url).toBe('/api/v2/purchasing/orders/po-1/close');
    expect(JSON.parse(init.body)).toEqual({ row_version: 7, reason: '잔량 없음' });
    expect(init.headers).toEqual({ 'Idempotency-Key': 'idem-1' });
  });

  it('close 가 없을 때의 cancel 대체 요청도 같은 row_version 을 쓴다', async () => {
    vi.mocked(v2Fetch)
      .mockRejectedValueOnce(Object.assign(new Error('없음'), { status: 404 }))
      .mockResolvedValueOnce({ ok: true } as any);
    const ok = await requestClosePO(vi.fn(), 'po-1', '잔량 없음', 7, 'idem-1');
    expect(ok).toBe(true);
    const [url, init] = vi.mocked(v2Fetch).mock.calls[1] as unknown as [string, { body: string }];
    expect(url).toBe('/api/v2/purchasing/orders/po-1/cancel');
    expect(JSON.parse(init.body)).toEqual({ row_version: 7, reason: '잔량 없음' });
  });
});
