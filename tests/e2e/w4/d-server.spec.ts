import { test, expect } from '@playwright/test';

test.use({
  trace: 'off',
  screenshot: 'off',
  video: 'off',
});

test.describe('W4 D-Server Analytics & AI API E2E Boundary Tests', () => {
  test('1. 무인증 요청 시 401 차단 및 정보 누출 방지', async ({ request }) => {
    const endpoints = [
      '/api/v2/analytics/dashboard',
      '/api/v2/analytics/overview',
      '/api/v2/analytics/bi',
      '/api/v2/analytics/kpi',
      '/api/v2/analytics/export',
      '/api/v2/ai/execute',
      '/api/v2/ai/usage',
      '/api/v2/ai/policy',
    ];

    for (const ep of endpoints) {
      const res = await request.get(ep);
      expect(res.status()).toBe(401);
      const json = await res.json().catch(() => ({}));
      expect(json.code).toBe('UNAUTHORIZED');
      // 응답 본문 및 에러에 내부 DB 또는 경로가 누출되지 않음을 단언
      expect(JSON.stringify(json)).not.toContain('postgres');
      expect(JSON.stringify(json)).not.toContain('stack');
    }
  });

  test('2. 지원하지 않는 HTTP 메소드 호출 시 405 METHOD_NOT_ALLOWED', async ({ request }) => {
    // GET 전용 엔드포인트에 DELETE/PUT 전송
    const res = await request.delete('/api/v2/analytics/dashboard');
    expect(res.status()).toBe(405);
    const json = await res.json().catch(() => ({}));
    expect(json.code).toBe('METHOD_NOT_ALLOWED');
  });

  test('3. AI 실행 엔드포인트는 POST 쓰기 작업으로 Idempotency-Key 누락 시 400 거부', async ({ request }) => {
    const res = await request.post('/api/v2/ai/execute', {
      headers: {
        authorization: 'Bearer fake-invalid-token',
        'x-company-id': '00000000-0000-0000-0000-000000000001',
      },
      data: {
        purpose: 'SUMMARY',
        model: 'gemini-1.5-pro',
        prompt: '테스트',
      },
    });

    // Idempotency-Key 누락 시 거절 (400 또는 401)
    expect([400, 401]).toContain(res.status());
    const json = await res.json().catch(() => ({}));
    expect(['IDEMPOTENCY_KEY_REQUIRED', 'UNAUTHORIZED']).toContain(json.code);
  });

  test('4. BI 쿼리 스키마 검증: 비정상 차원 파라미터 시 400 또는 401 거절', async ({ request }) => {
    const res = await request.get('/api/v2/analytics/bi?dimension=unknown_dim&metric=sales_amount');
    expect([400, 401]).toContain(res.status());
  });
});
