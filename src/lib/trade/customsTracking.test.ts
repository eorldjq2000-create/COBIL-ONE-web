import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchCustomsTracking, createDefaultCustomsFetcher, CustomsFetch } from './customsTracking';
import { TradeDocError } from './tradeDocModel';

describe('customsTracking', () => {
  const apiKey = 'test_secret_api_key_12345';
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch = vi.fn();
  });

  const makeResponse = (status: number, jsonPromise: Promise<any>): Response => ({
    ok: status >= 200 && status < 300,
    status,
    json: () => jsonPromise,
  } as unknown as Response);

  it('handles normal response with single object item', async () => {
    mockFetch.mockResolvedValue(
      makeResponse(200, Promise.resolve({
        response: {
          body: {
            items: {
              item: { prcsStts: '수입신고 수리', shipNm: 'EVER GIVEN', shcoFlcoCd: 'EVERGREEN', hsSgn: '8471' },
            },
          },
        },
      }))
    );

    const res = await fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey });
    expect(res).toEqual({
      cargMtNo: 'BL-001',
      prcsStts: '수입신고 수리',
      vessel: 'EVER GIVEN',
      carrier: 'EVERGREEN',
    });
    expect((res as any).hsSgn).toBeUndefined();
  });

  it('handles response where item is an array by picking the first element', async () => {
    mockFetch.mockResolvedValue(
      makeResponse(200, Promise.resolve({
        response: {
          body: {
            items: {
              item: [
                { prcsStts: '입항보고 수리', shipNm: 'SHIP 1' },
                { prcsStts: '통관보류', shipNm: 'SHIP 2' },
              ],
            },
          },
        },
      }))
    );

    const res = await fetchCustomsTracking('BL-002', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey });
    expect(res.prcsStts).toBe('입항보고 수리');
    expect(res.vessel).toBe('SHIP 1');
  });

  it('rejects without calling fetch when apiKey is missing or whitespace', async () => {
    for (const badKey of [null, '', '   ']) {
      await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey: badKey }))
        .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });
      expect(mockFetch).not.toHaveBeenCalled();
    }
  });

  it('handles HTTP error status codes (500, 404)', async () => {
    mockFetch.mockResolvedValue(makeResponse(500, Promise.resolve({})));
    await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });

    mockFetch.mockResolvedValue(makeResponse(404, Promise.resolve({})));
    await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });
  });

  it('handles non-JSON response and missing body items', async () => {
    mockFetch.mockResolvedValue(makeResponse(200, Promise.reject(new Error('Invalid JSON'))));
    await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });

    mockFetch.mockResolvedValue(makeResponse(200, Promise.resolve({ response: {} })));
    await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });

    mockFetch.mockResolvedValue(makeResponse(200, Promise.resolve({ response: { body: { items: { item: [] } } } })));
    await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });
  });

  it('handles missing, number, or empty prcsStts', async () => {
    for (const badStts of [undefined, 123, '', '   ']) {
      mockFetch.mockResolvedValue(
        makeResponse(200, Promise.resolve({ response: { body: { items: { item: { prcsStts: badStts } } } } }))
      );
      await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey }))
        .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });
    }
  });

  it('handles network error and timeout', async () => {
    mockFetch.mockRejectedValue(new Error('Connection timed out'));
    await expect(fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey }))
      .rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });
  });

  it('validates URL encoding and parameters without leaking secrets', async () => {
    mockFetch.mockResolvedValue(makeResponse(200, Promise.resolve({ response: { body: { items: { item: { prcsStts: 'OK' } } } } })));
    await fetchCustomsTracking('A B&C=1', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey: 'KEY WITH SPACE&1' });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const calledUrl = mockFetch.mock.calls[0][0];
    const calledTimeout = mockFetch.mock.calls[0][2];
    expect(calledUrl).toContain('crkyCn=KEY%20WITH%20SPACE%261');
    expect(calledUrl).toContain('cargMtNo=A%20B%26C%3D1');
    expect(calledTimeout).toBe(10000);

    // Error does not leak api key
    mockFetch.mockRejectedValue(new Error('Network fail with ' + apiKey));
    try {
      await fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey });
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeDocError);
      expect(String(err)).not.toContain(apiKey);
      expect(JSON.stringify(err)).not.toContain(apiKey);
    }
  });

  it('sanitizes HTML tags, control characters, truncates 100 chars, nulls non-strings', async () => {
    mockFetch.mockResolvedValue(
      makeResponse(200, Promise.resolve({
        response: {
          body: {
            items: {
              item: {
                prcsStts: '<b>수입신고</b> 수리\x00',
                shipNm: 'S'.repeat(150),
                shcoFlcoCd: 999,
              },
            },
          },
        },
      }))
    );

    const res = await fetchCustomsTracking('BL-001', { fetchImpl: mockFetch as unknown as CustomsFetch, apiKey });
    expect(res.prcsStts).toBe('수입신고 수리');
    expect(res.vessel?.length).toBe(100);
    expect(res.carrier).toBeNull();
  });

  it('createDefaultCustomsFetcher prioritizes CUSTOMS_API_KEY and throws if none set', async () => {
    vi.stubEnv('CUSTOMS_API_KEY', '');
    vi.stubEnv('DATA_GO_KR_API_KEY', '');
    const fetcher = createDefaultCustomsFetcher();
    await expect(fetcher('BL-001')).rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });

    vi.stubEnv('CUSTOMS_API_KEY', 'KEY_CUSTOMS');
    vi.stubEnv('DATA_GO_KR_API_KEY', 'KEY_DATA_GO');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Mocked fetch fail'));
    const fetcher2 = createDefaultCustomsFetcher();
    await expect(fetcher2('BL-001')).rejects.toMatchObject({ code: 'TRACKING_UNAVAILABLE' });
    expect(fetchSpy).toHaveBeenCalled();
    const calledUrl = fetchSpy.mock.calls[0][0] as string;
    expect(calledUrl).toContain('crkyCn=KEY_CUSTOMS');
    fetchSpy.mockRestore();
    vi.unstubAllEnvs();
  });
});
