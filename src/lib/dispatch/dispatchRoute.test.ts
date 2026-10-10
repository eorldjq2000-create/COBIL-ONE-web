import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { runDispatchRoute } from './dispatchRoute';
import { verifyUser } from '@/lib/api-auth';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/dispatch/requireWarehouseWrite', () => ({
  requireWarehouseWrite: vi.fn(),
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {},
}));

describe('runDispatchRoute', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function makeReq(url: string = 'http://localhost/api/test') {
    return new NextRequest(url, { method: 'POST' });
  }

  it('로그인 실패 시 work가 호출되지 않고 401(또는 지정 status)과 no-store 반환', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      error: '인증 실패',
      status: 401,
      uid: undefined as any,
      userData: null as any,
    });
    const work = vi.fn();
    const res = await runDispatchRoute(
      makeReq(),
      { params: Promise.resolve({ id: 'sheet_1' }) },
      work,
      '서버 오류'
    );
    expect(work).not.toHaveBeenCalled();
    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const json = await res.json();
    expect(json.error).toBe('인증 실패');
  });

  it('권한 없음(403) 시 work가 호출되지 않고 403과 no-store 반환', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      status: 200,
      uid: 'user1',
      userData: { company_code: 'cc_test' } as any,
    });
    vi.mocked(requireWarehouseWrite).mockResolvedValueOnce(
      new Response(JSON.stringify({ error: '권한 없음' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }) as any
    );
    const work = vi.fn();
    const res = await runDispatchRoute(
      makeReq(),
      { params: Promise.resolve({ id: 'sheet_1' }) },
      work,
      '서버 오류'
    );
    expect(work).not.toHaveBeenCalled();
    expect(res.status).toBe(403);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('ID 변형(빈 문자열, 상위 경로, 슬래시 포함, 65자) 시 400 반환 및 work 미호출', async () => {
    vi.mocked(verifyUser).mockResolvedValue({
      status: 200,
      uid: 'user1',
      userData: { company_code: 'cc_test' } as any,
    });
    vi.mocked(requireWarehouseWrite).mockResolvedValue(null);
    const work = vi.fn();

    const badIds = ['', '../x', 'a/b', 'a'.repeat(65)];
    for (const badId of badIds) {
      const res = await runDispatchRoute(
        makeReq(),
        { params: Promise.resolve({ id: badId }) },
        work,
        '서버 오류'
      );
      expect(res.status).toBe(400);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = await res.json();
      expect(body.error).toBe('배차표 ID 형식이 올바르지 않습니다.');
    }
    expect(work).not.toHaveBeenCalled();
  });

  it('정상 요청 시 로그인 사용자 정보 전달 및 쿼리 company_code=EVIL 무시', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'REAL_CC', name: '홍길동' } as any,
    });
    vi.mocked(requireWarehouseWrite).mockResolvedValueOnce(null);

    const work = vi.fn().mockResolvedValueOnce({ body: { ok: true }, status: 200 });
    const req = makeReq('http://localhost/api/test?company_code=EVIL');
    const res = await runDispatchRoute(
      req,
      { params: Promise.resolve({ id: 'sheet_valid_1' }) },
      work,
      '서버 오류'
    );

    expect(work).toHaveBeenCalledTimes(1);
    expect(work).toHaveBeenCalledWith({
      cc: 'REAL_CC',
      id: 'sheet_valid_1',
      uid: 'user_123',
      userData: { company_code: 'REAL_CC', name: '홍길동' },
      req,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: true });
  });

  it('4xx 오류 발생 시 status, code, details 전달', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'REAL_CC' } as any,
    });
    vi.mocked(requireWarehouseWrite).mockResolvedValueOnce(null);

    const errObj = Object.assign(new Error('확인되지 않은 출하'), {
      status: 409,
      code: 'NOT_CONFIRMED',
      details: { shipment_nos: ['SH-001'] },
    });
    const work = vi.fn().mockRejectedValueOnce(errObj);

    const res = await runDispatchRoute(
      makeReq(),
      { params: Promise.resolve({ id: 's1' }) },
      work,
      '서버 오류'
    );
    expect(res.status).toBe(409);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const json = await res.json();
    expect(json.error).toBe('확인되지 않은 출하');
    expect(json.code).toBe('NOT_CONFIRMED');
    expect(json.details).toEqual({ shipment_nos: ['SH-001'] });
  });

  it('일반 Error(secret-detail) 및 503 비4xx 오류는 500 마스킹되고 비밀 정보 노출 차단', async () => {
    vi.mocked(verifyUser).mockResolvedValue({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'REAL_CC' } as any,
    });
    vi.mocked(requireWarehouseWrite).mockResolvedValue(null);

    // 1. 일반 500 에러
    const work1 = vi.fn().mockRejectedValueOnce(new Error('secret-detail'));
    const res1 = await runDispatchRoute(
      makeReq(),
      { params: Promise.resolve({ id: 's1' }) },
      work1,
      '출발 처리 실패 메시지'
    );
    expect(res1.status).toBe(500);
    expect(res1.headers.get('Cache-Control')).toBe('no-store');
    const body1 = await res1.text();
    expect(body1).not.toContain('secret-detail');
    expect(body1).toContain('출발 처리 실패 메시지');

    // 2. 비4xx (예: 503)
    const err503 = Object.assign(new Error('service-unavailable-secret'), { status: 503 });
    const work2 = vi.fn().mockRejectedValueOnce(err503);
    const res2 = await runDispatchRoute(
      makeReq(),
      { params: Promise.resolve({ id: 's2' }) },
      work2,
      '출발 처리 실패 메시지'
    );
    expect(res2.status).toBe(500);
    expect(res2.headers.get('Cache-Control')).toBe('no-store');
    const body2 = await res2.text();
    expect(body2).not.toContain('service-unavailable-secret');
  });
});
