import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getPayment } from './portoneBilling';
import { fetchWithTimeout } from '../fetchWithTimeout';

vi.mock('../fetchWithTimeout', () => ({
  fetchWithTimeout: vi.fn(),
}));

describe('portoneBilling.notfound.test', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test_secret';
  });

  it('404 응답 시 NOT_FOUND 반환', async () => {
    vi.mocked(fetchWithTimeout).mockResolvedValueOnce({
      ok: false,
      status: 404,
      text: vi.fn().mockResolvedValue('Payment not found'),
    } as any);

    const res = await getPayment('pay_404');
    expect(res).toEqual({ ok: false, error: 'NOT_FOUND' });
  });

  it('500 응답 시 UNKNOWN 반환', async () => {
    vi.mocked(fetchWithTimeout).mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('Internal server error'),
    } as any);

    const res = await getPayment('pay_500');
    expect(res).toEqual({ ok: false, error: 'UNKNOWN' });
  });

  it('네트워크 오류 시 UNKNOWN 반환', async () => {
    vi.mocked(fetchWithTimeout).mockRejectedValueOnce(new Error('Network connection timeout'));

    const res = await getPayment('pay_network_err');
    expect(res).toEqual({ ok: false, error: 'UNKNOWN' });
  });
});
