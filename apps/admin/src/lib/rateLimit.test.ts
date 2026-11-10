import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkRateLimit, _resetRateLimitStore } from './rateLimit';
import * as rateLimitModule from './rateLimit';
// 라우트의 실제 의존성 로딩을 요청 처리 제한 시간과 분리한다.
import { POST as refundPOST } from '@/app/api/admin/refund/route';

const { mockReleaseRuleset, mockBatchCommit, mockGet } = vi.hoisted(() => ({
  mockReleaseRuleset: vi.fn(), mockBatchCommit: vi.fn(), mockGet: vi.fn(),
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
  constantTimeCompare: (a: string, b: string) => a === b,
}));

vi.mock('firebase-admin/security-rules', () => ({
  getSecurityRules: vi.fn(() => ({ releaseFirestoreRulesetFromSource: mockReleaseRuleset })),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(() => ({})),
  adminDb: {
    collection: vi.fn(() => ({
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: mockGet,
      doc: vi.fn(() => ({ get: mockGet, id: 'doc_1' })),
    })),
    batch: vi.fn(() => ({ update: vi.fn(), commit: mockBatchCommit })),
  },
}));

vi.mock('fs', () => ({
  default: { readFileSync: vi.fn(() => 'rules_version = "2"; allow write: if false; function isSuperAdmin() {}') },
  readFileSync: vi.fn(() => 'rules_version = "2"; allow write: if false; function isSuperAdmin() {}'),
}));

describe('1~5: checkRateLimit Unit Tests', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.useRealTimers();
  });

  it('1. limit 이내 연속 호출: 전부 success: true, remaining 감소', async () => {
    const res1 = await checkRateLimit('user_1', 3, 60);
    const res2 = await checkRateLimit('user_1', 3, 60);
    expect(res1.success && res1.remaining === 2).toBe(true);
    expect(res2.success && res2.remaining === 1).toBe(true);
  });

  it('2. 🔴 limit 초과: success: false', async () => {
    await checkRateLimit('user_lim', 2, 60);
    await checkRateLimit('user_lim', 2, 60);
    const res3 = await checkRateLimit('user_lim', 2, 60);
    expect(res3.success).toBe(false);
    expect(res3.remaining).toBe(0);
  });

  it('3. 🔴 윈도 경과 후: 다시 success: true (카운터 리셋)', async () => {
    vi.useFakeTimers();
    const now = Date.now();
    vi.setSystemTime(now);
    await checkRateLimit('user_exp', 1, 60);
    expect((await checkRateLimit('user_exp', 1, 60)).success).toBe(false);
    vi.advanceTimersByTime(61 * 1000);
    const resetRes = await checkRateLimit('user_exp', 1, 60);
    expect(resetRes.success && resetRes.remaining === 0).toBe(true);
    vi.useRealTimers();
  });

  it('4. 다른 키: 서로 영향 없음', async () => {
    await checkRateLimit('adm_A', 1, 60);
    expect((await checkRateLimit('adm_A', 1, 60)).success).toBe(false);
    const resB = await checkRateLimit('adm_B', 1, 60);
    expect(resB.success && resB.remaining === 0).toBe(true);
  });

  it('5. reset 값: 미래 시각이고 윈도 안에 있다', async () => {
    const start = Date.now();
    const res = await checkRateLimit('user_rst', 2, 3600);
    expect(res.reset).toBeGreaterThan(start);
    expect(res.reset).toBeLessThanOrEqual(start + 3600 * 1000);
    expect((await checkRateLimit('user_rst', 1, 3600)).reset).toBe(res.reset);
  });
});

describe('6~10: Route Rate Limiting Tests', () => {
  const origEnv = process.env;

  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    process.env = { ...origEnv, ADMIN_DEPLOY_SECRET: 'test-secret-token' };
  });

  afterEach(() => { process.env = origEnv; });

  it('6. 🔴 deploy-rules 4번째 호출: 429, 규칙 배포 0회', async () => {
    const { verifyAdmin } = await import('@/lib/auth/verifyAdmin');
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'deploy_uid', email: 'adm@cobil.kr', role: 'admin', sessionToken: 't' });
    const { POST: deployPOST } = await import('@/app/api/admin/deploy-rules/route');
    const req = () => new Request('http://localhost:3000/api/admin/deploy-rules', { method: 'POST', headers: { 'x-deploy-token': 'test-secret-token' } });

    for (let i = 0; i < 3; i++) expect((await deployPOST(req())).status).toBe(200);
    expect(mockReleaseRuleset).toHaveBeenCalledTimes(3);

    const fourth = await deployPOST(req());
    expect(fourth.status).toBe(429);
    const body = await fourth.json();
    expect(body.error).toContain('RATE_LIMIT_EXCEEDED');
    expect(body.limit).toBe(3);
    expect(mockReleaseRuleset).toHaveBeenCalledTimes(3); // 4번째 배포 0회
  });

  it('7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회', async () => {
    const started = performance.now();
    const { verifyAdmin } = await import('@/lib/auth/verifyAdmin');
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'refund_uid', email: 'adm@cobil.kr', role: 'admin', sessionToken: 't', superAdmin: true } as any);
    for (let i = 0; i < 20; i++) await checkRateLimit('admin_refund_refund_uid', 20, 3600);
    const prepared = performance.now();

    const res = await refundPOST(new Request('http://localhost:3000/api/admin/refund', { method: 'POST', body: JSON.stringify({ paymentId: 'p1' }) }));
    if (process.env.CX_FLAKY_PROFILE) console.info(`CX_PROFILE refund prepare=${(prepared - started).toFixed(1)}ms request=${(performance.now() - prepared).toFixed(1)}ms`);
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toContain('RATE_LIMIT_EXCEEDED');
    expect(body.limit).toBe(20);
    expect(mockBatchCommit).not.toHaveBeenCalled(); // 쓰기 0회
  });

  it('8. 🔴 키에 adminSession.uid 가 들어가는지: checkRateLimit 호출 인자 검증', async () => {
    const { verifyAdmin } = await import('@/lib/auth/verifyAdmin');
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'uid_spec_88', email: 'adm@cobil.kr', role: 'admin', sessionToken: 't' });
    const spy = vi.spyOn(rateLimitModule, 'checkRateLimit');
    const { POST: deployPOST } = await import('@/app/api/admin/deploy-rules/route');
    await deployPOST(new Request('http://localhost:3000/api/admin/deploy-rules', { method: 'POST', headers: { 'x-deploy-token': 'test-secret-token' } }));
    expect(spy).toHaveBeenCalledWith('admin_deploy_rules_uid_spec_88', 3, 3600);
  });

  it('9. 한도 이내: 기존 동작 그대로 정상 처리', async () => {
    const { verifyAdmin } = await import('@/lib/auth/verifyAdmin');
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'uid_normal', email: 'adm@cobil.kr', role: 'admin', sessionToken: 't' });
    const { POST: deployPOST } = await import('@/app/api/admin/deploy-rules/route');
    const res = await deployPOST(new Request('http://localhost:3000/api/admin/deploy-rules', { method: 'POST', headers: { 'x-deploy-token': 'test-secret-token' } }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

  it('10. system-config GET: 레이트리밋 미적용 (호출 0회)', async () => {
    const { verifyAdmin } = await import('@/lib/auth/verifyAdmin');
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'uid_reader', email: 'adm@cobil.kr', role: 'admin', sessionToken: 't' });
    mockGet.mockResolvedValue({ exists: true, data: () => ({ weather_enabled: true }) });
    const spy = vi.spyOn(rateLimitModule, 'checkRateLimit');
    const { GET: sysGET } = await import('@/app/api/admin/system-config/route');
    const res = await sysGET(new Request('http://localhost:3000/api/admin/system-config?docId=global_apis', { method: 'GET' }));
    expect(res.status).toBe(200);
    expect(spy).not.toHaveBeenCalled(); // GET 미적용 0회
  });
});

describe('11~12: 백도어 회귀 방지 Tests', () => {
  beforeEach(() => { _resetRateLimitStore(); });

  it('11. 🔴 백도어 회귀: 키가 admin_deploy_rules_admin_test_uid 일 때 limit 3 으로 4회 호출 시 4번째가 success: false', async () => {
    const key = 'admin_deploy_rules_admin_test_uid';
    const res1 = await checkRateLimit(key, 3, 3600);
    const res2 = await checkRateLimit(key, 3, 3600);
    const res3 = await checkRateLimit(key, 3, 3600);
    const res4 = await checkRateLimit(key, 3, 3600);
    expect(res1.success).toBe(true);
    expect(res2.success).toBe(true);
    expect(res3.success).toBe(true);
    expect(res4.success).toBe(false);
    expect(res4.remaining).toBe(0);
  });

  it('12. 🔴 백도어 회귀: 임의의 키 접미사 10종에 limit 1 로 2회씩 호출 시 전부 2번째가 success: false', async () => {
    const suffixes = ['_test', '_admin_test_uid', '_e2e', '_ci', '_mock', '_admin', '_bypass', '_staging', '_dev', '_debug'];
    for (const suffix of suffixes) {
      _resetRateLimitStore();
      const testKey = `test_key_prefix${suffix}`;
      const first = await checkRateLimit(testKey, 1, 60);
      const second = await checkRateLimit(testKey, 1, 60);
      expect(first.success).toBe(true);
      expect(second.success).toBe(false);
      expect(second.remaining).toBe(0);
    }
  });
});

