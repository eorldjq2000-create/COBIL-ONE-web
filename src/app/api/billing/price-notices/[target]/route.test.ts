import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { POST } from './route';
import { NextRequest } from 'next/server';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockNoticeUpdate = vi.fn();
const mockCompanyUpdate = vi.fn();
const mockNoticeGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((col) => {
      if (col === 'Companies') {
        return {
          doc: vi.fn(() => ({
            update: mockCompanyUpdate,
            collection: vi.fn((sub) => {
              if (sub === 'PriceNotices') {
                return {
                  doc: vi.fn(() => ({
                    get: mockNoticeGet,
                    update: mockNoticeUpdate,
                  })),
                };
              }
              return { doc: vi.fn() };
            }),
          })),
        };
      }
      return { doc: vi.fn() };
    }),
  })),
}));

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) assertNoDotsOrUndefined(value);
  }
}

describe('POST /api/billing/price-notices/[target]', () => {
  const target = '2026-11-20';
  const targetParams = { params: Promise.resolve({ target }) };

  beforeEach(() => {
    vi.clearAllMocks();
    // 시계 고정: 대상일 10일 전(KST). 고정 날짜 픽스처가 실제 날짜를 지나며 깨지던 결함(11-20 push 3차 coverage)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T00:00:00+09:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('미인증 401', async () => {
    mockVerifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest(`http://localhost/api/billing/price-notices/${target}`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'AGREE' }),
    });
    const res = await POST(req, targetParams);
    expect(res.status).toBe(401);
  });

  it('비소유자 403', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { role: 'staff', company_code: 'c1' } });
    const req = new NextRequest(`http://localhost/api/billing/price-notices/${target}`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'AGREE' }),
    });
    const res = await POST(req, targetParams);
    expect(res.status).toBe(403);
  });

  it('동의 창 밖(오늘 >= target 또는 이미 CONSENTED) 시 409 및 쓰기 0건', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u_master', userData: { role: 'master', company_code: 'c1' } });
    // 이미 CONSENTED 처리된 고지
    mockNoticeGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'CONSENTED', sent_on: '2026-10-21', target_charge_on: target }),
    });

    const req = new NextRequest(`http://localhost/api/billing/price-notices/${target}`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'AGREE' }),
    });
    const res = await POST(req, targetParams);
    expect(res.status).toBe(409);
    expect(mockNoticeUpdate).not.toHaveBeenCalled();
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('대상일 당일(오늘 == target)이면 PENDING 이어도 409 CONSENT_WINDOW_CLOSED 및 쓰기 0건', async () => {
    vi.setSystemTime(new Date('2026-11-20T09:00:00+09:00'));
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u_master', userData: { role: 'master', company_code: 'c1' } });
    mockNoticeGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'PENDING', sent_on: '2020-01-01', target_charge_on: target }),
    });
    const req = new NextRequest(`http://localhost/api/billing/price-notices/${target}`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'AGREE' }),
    });
    const res = await POST(req, targetParams);
    const json = await res.json();
    expect(res.status).toBe(409);
    expect(json.error).toBe('CONSENT_WINDOW_CLOSED');
    expect(mockNoticeUpdate).not.toHaveBeenCalled();
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('AGREE 정상 처리 시 notice status CONSENTED 업데이트', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u_master', userData: { role: 'master', company_code: 'c1' } });
    mockNoticeGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'PENDING', sent_on: '2020-01-01', target_charge_on: target }),
    });

    const req = new NextRequest(`http://localhost/api/billing/price-notices/${target}`, {
      method: 'POST',
      headers: { 'x-forwarded-for': '127.0.0.1', 'user-agent': 'Vitest-Agent' },
      body: JSON.stringify({ decision: 'AGREE', version: 'v1' }),
    });
    const res = await POST(req, targetParams);
    expect(res.status).toBe(200);
    expect(mockNoticeUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'CONSENTED',
        consent: expect.objectContaining({
          uid: 'u_master',
          ip: '127.0.0.1',
          ua: 'Vitest-Agent',
          version: 'v1',
        }),
      })
    );
  });

  it('DECLINE 처리 시 notice DECLINED 및 company auto_pay false, ENDED 업데이트', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u_master', userData: { role: 'master', company_code: 'c1' } });
    mockNoticeGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'PENDING', sent_on: '2020-01-01', target_charge_on: target }),
    });

    const req = new NextRequest(`http://localhost/api/billing/price-notices/${target}`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'DECLINE' }),
    });
    const res = await POST(req, targetParams);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(mockNoticeUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'DECLINED' }));
    expect(mockCompanyUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        'billing.auto_pay': false,
        'billing.status': 'ENDED',
        'billing.end_reason': 'NO_PRICE_CONSENT',
      })
    );
    assertNoDotsOrUndefined(json);
  });
});
