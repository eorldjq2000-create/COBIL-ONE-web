import { describe, expect, it, vi } from 'vitest';
import { createHometaxPopbillProvider } from './hometaxPopbillProvider';
import { createHometaxPopbillTransport } from './hometaxPopbillTransport';

describe('hometaxPopbillProvider', () => {
  const secretKey = btoa('test_secret_32bytes_key_01234567');

  function setupProvider(responses: Record<string, any>) {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/Token')) {
        return new Response(JSON.stringify({
          session_token: 'fake_token',
          expiration: '2030-01-01T00:00:00Z',
        }), { status: 200 });
      }

      for (const [key, val] of Object.entries(responses)) {
        if (url.includes(key)) {
          return new Response(JSON.stringify(val), { status: 200 });
        }
      }

      return new Response(JSON.stringify({ code: -999, message: 'Not found' }), { status: 404 });
    });

    const transport = createHometaxPopbillTransport({
      fetch: mockFetch as any,
      env: 'test',
      linkId: 'TEST_LINK',
      secretKey,
    });

    return { provider: createHometaxPopbillProvider(transport), mockFetch };
  }

  it('checks certificate when registered', async () => {
    const { provider } = setupProvider({
      '/HTTaxinvoice/Certificate': { code: 1, certificateExpiration: '20281231' },
    });
    const res = await provider.checkCertificate('1234567890');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.registered).toBe(true);
      expect(res.expiration).toBe('20281231');
    }
  });

  it('returns registered: false when cert is not registered (-11010005)', async () => {
    const { provider } = setupProvider({
      '/HTTaxinvoice/Certificate': { code: -11010005, message: '인증서 미등록' },
    });
    const res = await provider.checkCertificate('1234567890');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.registered).toBe(false);
    }
  });

  it('gets popup url', async () => {
    const { provider } = setupProvider({
      '/HTTaxinvoice/GetCertificatePopUpURL': { url: 'https://popbill.linkhub.co.kr/cert-popup' },
    });
    const res = await provider.getCertificatePopUpURL('1234567890');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.url).toBe('https://popbill.linkhub.co.kr/cert-popup');
    }
  });

  it('requests job and retrieves job state and search items', async () => {
    const { provider } = setupProvider({
      '/HTTaxinvoice/RequestJob': { jobID: 'JOB_999' },
      '/HTTaxinvoice/JOB_999/State': { jobState: 3, errorCode: 1 },
      '/HTTaxinvoice/JOB_999': {
        code: 1,
        total: 1,
        list: [
          {
            ntsconfirmNum: '20261015-41000000-00000001',
            writeDate: '20261015',
            invoicerCorpNum: '1112233333',
            invoicerCorpName: '테스트공급자',
            supplyCostTotal: 1000000,
            taxTotal: 100000,
          },
        ],
      },
    });

    const req = await provider.requestJob('1234567890', 'PURCHASE', '2026-10-01', '2026-12-31');
    expect(req.ok).toBe(true);
    if (!req.ok) return;

    const state = await provider.getJobState('1234567890', req.jobId);
    expect(state.ok).toBe(true);
    if (state.ok) expect(state.status).toBe('COMPLETED');

    const search = await provider.search('1234567890', req.jobId, 1, 10);
    expect(search.ok).toBe(true);
    if (search.ok) {
      expect(search.items.length).toBe(1);
      expect(search.items[0].kind).toBe('PURCHASE');
      expect(search.items[0].approval_no).toBe('20261015-41000000-00000001');
      expect(search.items[0].supply).toBe(1000000);
      expect(search.items[0].vat).toBe(100000);
      expect(search.items[0].counterparty_biz_no).toBe('1112233333');
      expect(search.items[0].counterparty_name).toBe('테스트공급자');
    }
  });
});
