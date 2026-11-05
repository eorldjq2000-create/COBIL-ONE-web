import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requestPopbillIssue, getPopbillInvoiceInfo } from './popbillClient';
import { issueLinkhubToken, getPopbillSessionToken, clearTokenCache } from './popbillAuth';

describe('popbillClient and popbillAuth spec tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearTokenCache();
  });

  it('1. Linkhub 토큰 발급 시 올바른 헤더 및 서명(HMAC-SHA256) 생성 및 세션 토큰 반환', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: any = null;

    const mockFetcher = vi.fn().mockImplementation(async (url: string, init: any) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      capturedBody = JSON.parse(init.body);
      return {
        status: 200,
        text: async () => JSON.stringify({
          session_token: 'SESSION_TOKEN_123',
          expiration: '2026-11-05T20:00:00Z',
        }),
      };
    });

    const res = await issueLinkhubToken({
      linkId: 'test_link_id',
      secretKey: Buffer.from('my_secret_key_12345').toString('base64'),
      corpNum: '123-45-67890',
      mode: 'live',
      fetcher: mockFetcher as any,
    });

    expect(res.token).toBe('SESSION_TOKEN_123');
    expect(capturedUrl).toBe('https://auth.linkhub.co.kr/POPBILL/Token');
    expect(capturedHeaders['Authorization']).toMatch(/^LINKHUB test_link_id /);
    expect(capturedHeaders['X-LH-Version']).toBe('2.0');
    expect(capturedBody.access_id).toBe('1234567890');
    expect(capturedBody.scope).toEqual(['member', '110']);
  });

  it('2. getPopbillSessionToken 캐싱 확인 (유효기간 내 재호출 시 fetch 1회만 실행)', async () => {
    let fetchCount = 0;
    const mockFetcher = vi.fn().mockImplementation(async () => {
      fetchCount++;
      return {
        status: 200,
        text: async () => JSON.stringify({
          session_token: 'CACHED_TOKEN_XYZ',
          expiration: new Date(Date.now() + 600000).toISOString(),
        }),
      };
    });

    const opts = {
      linkId: 'test_link',
      secretKey: Buffer.from('secret_123').toString('base64'),
      corpNum: '1234567890',
      mode: 'live' as const,
      fetcher: mockFetcher as any,
    };

    const token1 = await getPopbillSessionToken(opts);
    const token2 = await getPopbillSessionToken(opts);

    expect(token1).toBe('CACHED_TOKEN_XYZ');
    expect(token2).toBe('CACHED_TOKEN_XYZ');
    expect(fetchCount).toBe(1); // 캐시되어 1번만 fetch
  });

  it('3. requestPopbillIssue 호출 시 ISSUE 오버라이드 및 품목(detailList), KST 작성일자 전송', async () => {
    let capturedApiUrl = '';
    let capturedApiHeaders: Record<string, string> = {};
    let capturedApiBody: any = null;

    const mockFetcher = vi.fn().mockImplementation(async (url: string, init: any) => {
      if (url.includes('/Token')) {
        return {
          status: 200,
          text: async () => JSON.stringify({
            session_token: 'VALID_SESSION_TOKEN',
            expiration: new Date(Date.now() + 600000).toISOString(),
          }),
        };
      }
      capturedApiUrl = url;
      capturedApiHeaders = init.headers;
      capturedApiBody = JSON.parse(init.body);
      return {
        status: 200,
        text: async () => JSON.stringify({
          code: 1,
          message: '발행 성공',
          confirmNum: '20261105-41000000-88888888',
        }),
      };
    });

    const status = {
      configured: true,
      credentials: {
        link_id: 'test_link',
        secret_key: Buffer.from('secret_123').toString('base64'),
        mode: 'live' as const,
      },
    };

    const payload = {
      mgt_key: 'SUB-pay_12345',
      write_date: '20261105',
      total_amount: 55000,
      supply_amount: 50000,
      tax_amount: 5000,
      buyer_corp_num: '1234567890',
      buyer_corp_name: '고객사',
      buyer_ceo_name: '김고객',
      supplier_corp_num: '9876543210',
      supplier_corp_name: '공급사',
      supplier_ceo_name: '이공급',
      supplier_addr: '서울시',
    };

    const res = await requestPopbillIssue(payload, status, { fetcher: mockFetcher as any });
    expect(res.ok).toBe(true);
    expect(res.nts_confirm_no).toBe('20261105-41000000-88888888');

    expect(capturedApiUrl).toBe('https://popbill.linkhub.co.kr/Taxinvoice');
    expect(capturedApiHeaders['X-HTTP-Method-Override']).toBe('ISSUE');
    expect(capturedApiHeaders['Authorization']).toBe('Bearer VALID_SESSION_TOKEN');
    expect(capturedApiHeaders['X-LH-Version']).toBe('2.0');

    expect(capturedApiBody.writeDate).toBe('20261105');
    expect(capturedApiBody.invoicerMgtKey).toBe('SUB-pay_12345');
    expect(capturedApiBody.detailList).toHaveLength(1);
    expect(capturedApiBody.detailList[0].itemName).toBe('COBIL-ONE 월간 구독료');
  });

  it('4. getPopbillInvoiceInfo 로 기발행 상태코드(stateCode: 300) 조회', async () => {
    const mockFetcher = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/Token')) {
        return {
          status: 200,
          text: async () => JSON.stringify({ session_token: 'TOK', expiration: new Date(Date.now() + 600000).toISOString() }),
        };
      }
      return {
        status: 200,
        text: async () => JSON.stringify({
          stateCode: 300,
          ntsConfirmNum: '20261105-41000000-77777777',
          message: '발행완료 상태',
        }),
      };
    });

    const status = {
      configured: true,
      credentials: {
        link_id: 'test_link',
        secret_key: Buffer.from('secret_123').toString('base64'),
        mode: 'live' as const,
      },
    };

    const info = await getPopbillInvoiceInfo('SUB-pay_12345', status, { fetcher: mockFetcher as any });
    expect(info.ok).toBe(true);
    expect(info.stateCode).toBe(300);
    expect(info.ntsConfirmNum).toBe('20261105-41000000-77777777');
  });

  it('5. getPopbillInvoiceInfo 토큰 발급 시 corpNum으로 공급자 사업자번호를 전달해야 한다 (0000000000 금지)', async () => {
    let capturedCorpNum = '';
    const mockFetcher = vi.fn().mockImplementation(async (url: string, init?: any) => {
      if (url.includes('/Token')) {
        const body = JSON.parse(init.body);
        capturedCorpNum = body.access_id;
        return {
          status: 200,
          text: async () => JSON.stringify({ session_token: 'TOK', expiration: new Date(Date.now() + 600000).toISOString() }),
        };
      }
      return {
        status: 200,
        text: async () => JSON.stringify({ stateCode: 300, ntsConfirmNum: '20261105-41000000-77777777' }),
      };
    });

    const status = {
      configured: true,
      credentials: {
        link_id: 'test_link',
        secret_key: Buffer.from('secret_123').toString('base64'),
        mode: 'live' as const,
      },
    };

    await getPopbillInvoiceInfo('SUB-pay_12345', status, { fetcher: mockFetcher as any });
    expect(capturedCorpNum).toBe('1432902140');
  });
});
