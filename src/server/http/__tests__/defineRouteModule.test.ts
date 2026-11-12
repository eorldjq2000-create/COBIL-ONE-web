import { describe, it, expect, vi, beforeEach } from 'vitest';
import { defineRoute } from '../defineRoute';
import * as checkModule from '../../modules/checkModule';
import * as verifyAccessTokenModule from '../../auth/verifyAccessToken';
import * as poolModule from '../../db/pool';

describe('defineRoute - W4 모듈 플래그 검증', () => {
  const dummyUser = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'test@example.com',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: new Date().toISOString(),
  };

  const fakeClient = {
    query: vi.fn(),
    release: vi.fn(),
  };

  const fakePool = {
    connect: vi.fn().mockResolvedValue(fakeClient),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(verifyAccessTokenModule, 'verifyAccessToken').mockResolvedValue(dummyUser as any);
    vi.spyOn(poolModule, 'getPool').mockReturnValue(fakePool as any);

    // 기본 멤버십 쿼리 응답 목
    fakeClient.query.mockImplementation(async (sql: string) => {
      if (typeof sql === 'string' && sql.includes('app.member')) {
        return { rows: [{ member_id: '22222222-2222-2222-2222-222222222222' }] };
      }
      return { rows: [] };
    });
  });

  it('module 옵션이 지정된 라우트: 모듈이 꺼져 있으면 403 MODULE_DISABLED 반환', async () => {
    vi.spyOn(checkModule, 'assertModuleEnabled').mockRejectedValue(
      new (await import('../errors')).HttpError(403, 'MODULE_DISABLED', '비활성화된 모듈입니다')
    );

    const handler = vi.fn().mockResolvedValue({ success: true });
    const route = defineRoute({
      method: 'GET',
      module: 'I',
      readOnly: true,
      handler,
    });

    const req = new Request('http://localhost/api/v2/test', {
      method: 'GET',
      headers: {
        authorization: 'Bearer valid-token',
        'x-company-id': '33333333-3333-3333-3333-333333333333',
      },
    });

    const res = await route(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('MODULE_DISABLED');
    expect(handler).not.toHaveBeenCalled();
  });

  it('module 옵션이 지정된 라우트: 모듈이 켜져 있으면 정상 200 반환', async () => {
    vi.spyOn(checkModule, 'assertModuleEnabled').mockResolvedValue(undefined);

    const handler = vi.fn().mockResolvedValue({ message: 'ok' });
    const route = defineRoute({
      method: 'GET',
      module: 'I',
      readOnly: true,
      handler,
    });

    const req = new Request('http://localhost/api/v2/test', {
      method: 'GET',
      headers: {
        authorization: 'Bearer valid-token',
        'x-company-id': '33333333-3333-3333-3333-333333333333',
      },
    });

    const res = await route(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ message: 'ok' });
    expect(handler).toHaveBeenCalled();
  });

  it('module 옵션이 없고 표에 없는 경로(/api/v2/test): 403 MODULE_UNMAPPED, assertModuleEnabled·핸들러 미호출', async () => {
    const assertSpy = vi.spyOn(checkModule, 'assertModuleEnabled');
    const handler = vi.fn().mockResolvedValue({ message: 'no module option' });
    const route = defineRoute({
      method: 'GET',
      readOnly: true,
      handler,
    });

    const req = new Request('http://localhost/api/v2/test', {
      method: 'GET',
      headers: {
        authorization: 'Bearer valid-token',
        'x-company-id': '33333333-3333-3333-3333-333333333333',
      },
    });

    const res = await route(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('MODULE_UNMAPPED');
    expect(assertSpy).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it('module 옵션이 없고 늘 켜짐 경로(/api/v2/me/test): C 로 판정 후 200', async () => {
    const assertSpy = vi.spyOn(checkModule, 'assertModuleEnabled');
    const handler = vi.fn().mockResolvedValue({ message: 'no module option' });
    const route = defineRoute({
      method: 'GET',
      readOnly: true,
      handler,
    });

    const req = new Request('http://localhost/api/v2/me/test', {
      method: 'GET',
      headers: {
        authorization: 'Bearer valid-token',
        'x-company-id': '33333333-3333-3333-3333-333333333333',
      },
    });

    const res = await route(req);
    expect(res.status).toBe(200);
    expect(assertSpy).toHaveBeenCalledWith(
      expect.anything(),
      '33333333-3333-3333-3333-333333333333',
      'C',
      'GET'
    );
    expect(handler).toHaveBeenCalled();
  });

  it('module 옵션이 지정된 라우트: assertModuleEnabled에서 503 에러 발생 시 503 MODULE_CHECK_FAILED 반환 및 핸들러 미실행', async () => {
    vi.spyOn(checkModule, 'assertModuleEnabled').mockRejectedValue(
      new (await import('../errors')).HttpError(503, 'MODULE_CHECK_FAILED', '모듈 활성화 여부를 확인할 수 없습니다')
    );

    const handler = vi.fn().mockResolvedValue({ success: true });
    const route = defineRoute({
      method: 'POST',
      module: 'I',
      handler,
    });

    const req = new Request('http://localhost/api/v2/test', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-token',
        'x-company-id': '33333333-3333-3333-3333-333333333333',
        'idempotency-key': 'test-idemp-key',
      },
    });

    const res = await route(req);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe('MODULE_CHECK_FAILED');
    expect(handler).not.toHaveBeenCalled();
  });
});
