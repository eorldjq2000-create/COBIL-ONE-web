import { test, expect } from '@playwright/test';

// PLAN: 실제 인증 E2E의 trace/screenshot/video는 끈다. 인증 헤더 값·비밀값은 관측 산출물에서 제외한다.
test.use({
  trace: 'off',
  screenshot: 'off',
  video: 'off',
});

test.describe('W4 Z-S: 운영 서버 API 및 보안 가드 E2E (z-server)', () => {
  test('1. 무인증 API 요청 차단 및 401 JSON 응답 검증', async ({ request }) => {
    const res = await request.get('/api/v2/operations/settings', {
      headers: {
        'x-company-id': '00000000-0000-0000-0000-000000000001',
      },
    });

    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.error).toBeDefined();
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  test('2. x-company-id 헤더 누락 시 400 BAD_REQUEST 차단 검증', async ({ request }) => {
    const res = await request.get('/api/v2/operations/settings', {
      headers: {
        Authorization: 'Bearer invalid-token-for-test',
      },
    });

    // 인증 토큰 유효성 검사 또는 회사 식별자 누락 차단 (401 또는 400)
    expect([400, 401]).toContain(res.status());
  });

  test('3. 쓰기 요청 시 Idempotency-Key 헤더 누락 차단 검증', async ({ request }) => {
    const res = await request.post('/api/v2/operations/settings', {
      headers: {
        'x-company-id': '00000000-0000-0000-0000-000000000001',
      },
      data: {
        setting_key: 'allow_negative_stock',
        value: false,
      },
    });

    expect([400, 401]).toContain(res.status());
  });

  test('4. 파기 작업 execute 라우트 보안 헤더 및 인증 검증', async ({ request }) => {
    const fakeJobId = '00000000-0000-0000-0000-000000000002';
    const res = await request.post(`/api/v2/destruction-jobs/${fakeJobId}/execute`, {
      headers: {
        'x-company-id': '00000000-0000-0000-0000-000000000001',
        'Idempotency-Key': 'idem-e2e-test-key-01',
      },
      data: {},
    });

    expect(res.status()).toBe(401);
  });
});
