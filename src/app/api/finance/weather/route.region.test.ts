import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockFetchWithTimeout = vi.fn();
vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: (...args: unknown[]) => mockFetchWithTimeout(...args),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/http/clientIp', () => ({
  getClientIp: vi.fn().mockReturnValue('127.0.0.1'),
}));

const mockDocGet = vi.fn();
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: () => ({
      doc: () => ({
        get: mockDocGet,
      }),
    }),
  }),
}));

import { GET } from './route';

describe('GET /api/finance/weather (region support)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        weather_key: 'test_kma_key',
        weather_enabled: true,
      }),
    });
    mockFetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({
        response: {
          body: {
            items: {
              item: [
                { category: 'T1H', obsrValue: '18.5' },
                { category: 'PTY', obsrValue: '0' },
              ],
            },
          },
        },
      }),
    });
  });

  it('uses busan coordinates grid (nx=98, ny=76) when region=busan is requested', async () => {
    const req = new NextRequest('http://localhost/api/finance/weather?region=busan');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.location).toBe('부산');
    expect(body.nx).toBe(98);
    expect(body.ny).toBe(76);

    expect(mockFetchWithTimeout).toHaveBeenCalled();
    const calledUrl = mockFetchWithTimeout.mock.calls[0][0] as string;
    expect(calledUrl).toContain('nx=98');
    expect(calledUrl).toContain('ny=76');
  });

  it('falls back to seoul (nx=60, ny=127) when region is missing or invalid', async () => {
    // 1. Missing region
    const reqMissing = new NextRequest('http://localhost/api/finance/weather');
    const resMissing = await GET(reqMissing);
    expect(resMissing.status).toBe(200);
    const bodyMissing = await resMissing.json();
    expect(bodyMissing.location).toBe('서울');
    expect(bodyMissing.nx).toBe(60);
    expect(bodyMissing.ny).toBe(127);

    // 2. Unknown region 'xx'
    mockFetchWithTimeout.mockClear();
    const reqInvalid = new NextRequest('http://localhost/api/finance/weather?region=xx');
    const resInvalid = await GET(reqInvalid);
    expect(resInvalid.status).toBe(200);
    const bodyInvalid = await resInvalid.json();
    expect(bodyInvalid.location).toBe('서울');
    expect(bodyInvalid.nx).toBe(60);
    expect(bodyInvalid.ny).toBe(127);
  });

  it('ignores lat and lon query params and defaults to seoul', async () => {
    // Even if lat and lon for busan are provided, without region it should default to seoul
    const req = new NextRequest('http://localhost/api/finance/weather?lat=35.1796&lon=129.0756');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.location).toBe('서울');
    expect(body.nx).toBe(60);
    expect(body.ny).toBe(127);
  });

  it('never calls external reverse geocoding (nominatim)', async () => {
    const req = new NextRequest('http://localhost/api/finance/weather?region=jeju');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.location).toBe('제주');

    const allUrls = mockFetchWithTimeout.mock.calls.map((call) => call[0] as string);
    const nominatimCalls = allUrls.filter((url) => url.includes('nominatim'));
    expect(nominatimCalls.length).toBe(0);
  });
});
