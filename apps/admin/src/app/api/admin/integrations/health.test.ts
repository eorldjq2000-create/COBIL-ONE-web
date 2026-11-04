import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET as getHealth } from './health/route';
import { POST as runTest } from './[provider]/test/route';
import { resetTestRateLimitCache } from '@/lib/integrations/healthService';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: vi.fn((msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } })
  ),
  logAuditEvent: vi.fn(),
}));

const mockDocSet = vi.fn().mockResolvedValue(undefined);
const mockDocGet = vi.fn();
const mockCollection = vi.fn(() => ({
  doc: vi.fn(() => ({
    get: mockDocGet,
    set: mockDocSet,
  })),
  get: vi.fn(async () => [
    {
      id: 'popbill',
      data: () => ({ provider: 'popbill', last_test_ok: true, recent_failures: [] }),
    },
    {
      id: 'codef',
      data: () => ({
        provider: 'codef',
        last_test_ok: false,
        recent_failures: [{ at: 1000, code: 'TIMEOUT', route: 'codefClient' }],
      }),
    },
  ]),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: () => mockCollection(),
  },
}));

import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

describe('Admin Integration Health API (ADM-F3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetTestRateLimitCache();
  });

  it('GET /api/admin/integrations/health: 전체 공급자 상태 및 문제 건수를 반환한다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'admin_1', superAdmin: false });
    const req = new Request('http://localhost/api/admin/integrations/health');
    const res = await getHealth(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.issueCount).toBe(1); // codef has issue
    expect(body.providers.popbill.last_test_ok).toBe(true);
    expect(body.providers.codef.recent_failures).toHaveLength(1);
  });

  it('POST /api/admin/integrations/edi/test: EDI 중계는 테스트 미지원으로 반환한다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'super_1', superAdmin: true });
    const req = new Request('http://localhost/api/admin/integrations/edi/test', { method: 'POST' });
    const res = await runTest(req, { params: { provider: 'edi' } });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe('UNSUPPORTED');
    expect(logAuditEvent).toHaveBeenCalledWith('INTEGRATION_HEALTH_TEST', expect.anything(), expect.objectContaining({
      provider: 'edi',
    }));
  });

  it('POST /api/admin/integrations/popbill/test: 정상 설정 시 테스트 통과 결과를 저장한다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'super_1', superAdmin: true });
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ popbill_id: 'cobil_1', popbill_auth_key_enc: 'enc_1234' }),
    });

    const req = new Request('http://localhost/api/admin/integrations/popbill/test', { method: 'POST' });
    const res = await runTest(req, { params: { provider: 'popbill' } });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.code).toBe('POPBILL_CONFIGURED');
    expect(mockDocSet).toHaveBeenCalled();
  });

  it('동일 공급자에 대해 1분 3회 초과 테스트 시 429 레이트리밋을 반환한다', async () => {
    (verifyAdmin as any).mockResolvedValue({ uid: 'super_1', superAdmin: true });
    mockDocGet.mockResolvedValue({ exists: true, data: () => ({ weather_key: 'key' }) });

    for (let i = 0; i < 3; i++) {
      const req = new Request('http://localhost/api/admin/integrations/weather/test', { method: 'POST' });
      const res = await runTest(req, { params: { provider: 'weather' } });
      expect(res.status).toBe(200);
    }

    // 4번째 호출
    const req4 = new Request('http://localhost/api/admin/integrations/weather/test', { method: 'POST' });
    const res4 = await runTest(req4, { params: { provider: 'weather' } });
    expect(res4.status).toBe(429);
    const body4 = await res4.json();
    expect(body4.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
