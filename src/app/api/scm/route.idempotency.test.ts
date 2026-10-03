import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  handleScmAction: vi.fn(),
  checkCompanyModules: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/scm/scm.service', () => ({ handleScmAction: mocks.handleScmAction }));
vi.mock('@/lib/subscription/apiModuleGate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/subscription/apiModuleGate')>();
  return {
    ...actual,
    checkCompanyModules: mocks.checkCompanyModules,
  };
});

import { POST } from './route';

const makePostReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/scm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/scm - Idempotency Guard', () => {
  const dbStore = new Map<string, Record<string, unknown>>();

  beforeEach(() => {
    vi.clearAllMocks();
    dbStore.clear();

    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-master-1',
      userData: { company_code: 'COMP_A', role: 'master' },
    });

    const mockCompanyRef = {
      collection: vi.fn((colName: string) => {
        if (colName === 'IdempotentKeys') {
          return {
            doc: vi.fn((key: string) => ({
              create: vi.fn(async (data: Record<string, unknown>) => {
                if (key.includes('transient')) {
                  throw Object.assign(new Error('14 UNAVAILABLE'), { code: 14 });
                }
                if (dbStore.has(key)) {
                  throw Object.assign(new Error('6 ALREADY_EXISTS'), { code: 6 });
                }
                dbStore.set(key, data);
              }),
              delete: vi.fn(async () => {
                dbStore.delete(key);
              }),
            })),
          };
        }
        return { doc: vi.fn() };
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) =>
        col === 'Companies' ? { doc: vi.fn(() => mockCompanyRef) } : { doc: vi.fn() }
      ),
    });
  });

  it('처리 실패 후 같은 키 재요청 -> 처리 함수 2번 호출 (키 삭제 후 재시도 허용)', async () => {
    mocks.handleScmAction.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'DB error' }), { status: 500 })
    );

    const req1 = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'fail-key-1' },
    });
    const res1 = await POST(req1);
    expect(res1.status).toBe(500);
    expect(mocks.handleScmAction).toHaveBeenCalledTimes(1);
    expect(dbStore.has('fail-key-1')).toBe(false);

    mocks.handleScmAction.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );

    const req2 = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'fail-key-1' },
    });
    const res2 = await POST(req2);
    expect(res2.status).toBe(200);
    expect(mocks.handleScmAction).toHaveBeenCalledTimes(2);
    expect(dbStore.has('fail-key-1')).toBe(true);
  });

  it('성공 후 재요청 -> bypassed 반환 및 처리 1번만 실행', async () => {
    mocks.handleScmAction.mockResolvedValue(
      new Response(JSON.stringify({ success: true, order_id: 'SO-100' }), { status: 200 })
    );

    const req1 = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'succ-key-1' },
    });
    const res1 = await POST(req1);
    expect(res1.status).toBe(200);
    expect(mocks.handleScmAction).toHaveBeenCalledTimes(1);
    expect(dbStore.has('succ-key-1')).toBe(true);

    const req2 = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'succ-key-1' },
    });
    const res2 = await POST(req2);
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2).toEqual({ success: true, bypassed: true });
    expect(mocks.handleScmAction).toHaveBeenCalledTimes(1);
  });

  it('동시 2건 -> create 충돌 1건 bypassed, 1건 성공', async () => {
    mocks.handleScmAction.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });

    const reqA = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'race-key-1' },
    });
    const reqB = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'race-key-1' },
    });

    const [resA, resB] = await Promise.all([POST(reqA), POST(reqB)]);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const jsonA = await resA.json();
    const jsonB = await resB.json();

    const responses = [jsonA, jsonB];
    const bypassedCount = responses.filter((r) => r.bypassed === true).length;
    const successCount = responses.filter((r) => r.bypassed !== true && r.success === true).length;

    expect(bypassedCount).toBe(1);
    expect(successCount).toBe(1);
    expect(mocks.handleScmAction).toHaveBeenCalledTimes(1);
  });

  it('키 형식 검증(1~128자, / 금지) 위반 시 400 반환', async () => {
    const invalidSlash = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'invalid/key/slash' },
    });
    const resSlash = await POST(invalidSlash);
    expect(resSlash.status).toBe(400);
    expect(await resSlash.json()).toEqual({ error: 'Invalid idempotency_key' });

    const invalidEmpty = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: '' },
    });
    const resEmpty = await POST(invalidEmpty);
    expect(resEmpty.status).toBe(400);

    const invalidLong = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'a'.repeat(129) },
    });
    const resLong = await POST(invalidLong);
    expect(resLong.status).toBe(400);
    expect(mocks.handleScmAction).not.toHaveBeenCalled();
  });

  it('create 가 일시 장애 예외 -> 500·처리 0회', async () => {
    const req = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { idempotency_key: 'transient-fail-key' },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(mocks.handleScmAction).not.toHaveBeenCalled();
  });
});
