import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyUser } from '@/lib/api-auth';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { releaseDispatchSheet } from '@/services/logistics/dispatchRelease';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/dispatch/requireWarehouseWrite', () => ({
  requireWarehouseWrite: vi.fn(),
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {},
}));

vi.mock('@/services/logistics/dispatchRelease', () => ({
  releaseDispatchSheet: vi.fn(),
}));

describe('POST /api/logistics/dispatch/sheets/[id]/release', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    vi.mocked(verifyUser).mockResolvedValue({
      status: 200,
      uid: 'user_admin',
      userData: { company_code: 'COMPANY_A', uid: 'user_admin' } as any,
    });
    vi.mocked(requireWarehouseWrite).mockResolvedValue(null);
  });

  function makeReq(body: any = { version: 1 }) {
    return new NextRequest('http://localhost/api/logistics/dispatch/sheets/sheet_123/release', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    });
  }

  it('성공 시 200 응답과 결과 본문 및 no-store 헤더 반환', async () => {
    vi.mocked(releaseDispatchSheet).mockResolvedValueOnce({
      id: 'sheet_123',
      status: 'RELEASED',
      version: 2,
      sms: 'SENT',
    });

    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'sheet_123' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const json = await res.json();
    expect(json).toEqual({
      id: 'sheet_123',
      status: 'RELEASED',
      version: 2,
      sms: 'SENT',
    });
  });

  it('INSUFFICIENT_COINS 시 402 응답, 본문 status: "RELEASED", code, 안내 문구 반환', async () => {
    vi.mocked(releaseDispatchSheet).mockResolvedValueOnce({
      id: 'sheet_123',
      status: 'RELEASED',
      version: 2,
      sms: 'FAILED',
      sms_code: 'INSUFFICIENT_COINS',
    });

    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'sheet_123' }) });
    expect(res.status).toBe(402);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const json = await res.json();
    expect(json.status).toBe('RELEASED');
    expect(json.code).toBe('INSUFFICIENT_COINS');
    expect(json.error).toBe('문자 코인이 부족합니다. 링크 복사로 전달하세요.');
  });

  it('서비스가 NOT_CONFIRMED(409) 던지면 409 상태코드, code, details 전달', async () => {
    const errObj = Object.assign(new Error('미확정 출하 포함'), {
      status: 409,
      code: 'NOT_CONFIRMED',
      details: { shipment_nos: ['SH-1', 'SH-2'] },
    });
    vi.mocked(releaseDispatchSheet).mockRejectedValueOnce(errObj);

    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'sheet_123' }) });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('NOT_CONFIRMED');
    expect(json.details).toEqual({ shipment_nos: ['SH-1', 'SH-2'] });
  });

  it('일반 Error("secret-detail") 발생 시 500 마스킹되고 본문에 유출되지 않음', async () => {
    vi.mocked(releaseDispatchSheet).mockRejectedValueOnce(new Error('secret-detail'));

    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'sheet_123' }) });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('secret-detail');
    expect(text).toContain('출발 처리 중 서버 오류가 발생했습니다.');
  });

  it('서비스에 넘긴 deps(baseUrl, smsMode)가 환경변수를 올바르게 반영', async () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://custom.dispatch.domain';
    process.env.VERCEL_ENV = 'production';

    vi.mocked(releaseDispatchSheet).mockResolvedValueOnce({
      id: 'sheet_123',
      status: 'RELEASED',
      version: 2,
      sms: 'SENT',
    });

    await POST(makeReq(), { params: Promise.resolve({ id: 'sheet_123' }) });
    expect(releaseDispatchSheet).toHaveBeenCalledTimes(1);
    const depsPassed = vi.mocked(releaseDispatchSheet).mock.calls[0][5];
    expect(depsPassed.baseUrl).toBe('https://custom.dispatch.domain');
    expect(depsPassed.smsMode).toBe('off');
  });

  it('요청 본문이 유효한 JSON이 아니어도 에러 없이 빈 객체({})를 서비스에 전달', async () => {
    vi.mocked(releaseDispatchSheet).mockResolvedValueOnce({
      id: 'sheet_123',
      status: 'RELEASED',
      version: 2,
      sms: 'SENT',
    });

    const req = new NextRequest('http://localhost/api/test', {
      method: 'POST',
      body: 'invalid-non-json-string',
      headers: { 'Content-Type': 'application/json' },
    });

    await POST(req, { params: Promise.resolve({ id: 'sheet_123' }) });
    expect(releaseDispatchSheet).toHaveBeenCalledTimes(1);
    const bodyPassed = vi.mocked(releaseDispatchSheet).mock.calls[0][3];
    expect(bodyPassed).toEqual({});
  });
});
