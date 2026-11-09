import { expect, test } from '@playwright/test';

// PLAN.md 규격: 실제 인증 E2E의 trace/screenshot/video는 끈다
test.use({
  trace: 'off',
  screenshot: 'off',
  video: 'off',
});

test.describe('W4 U-S: 포털 서버 HTTP 엔드포인트 보안 및 거부 가드 (E2E)', () => {
  test('1. 미인증 /api/v2/portal/me 요청 시 401 UNAUTHORIZED 응답을 반환해야 한다', async ({ request }) => {
    const res = await request.get('/api/v2/portal/me');
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  test('2. 미인증 /api/v2/portal/orders 요청 시 401 UNAUTHORIZED 응답을 반환해야 한다', async ({ request }) => {
    const res = await request.get('/api/v2/portal/orders');
    expect(res.status()).toBe(401);
  });

  test('3. 미인증 /api/v2/portal/shipments 요청 시 401 UNAUTHORIZED 응답을 반환해야 한다', async ({ request }) => {
    const res = await request.get('/api/v2/portal/shipments');
    expect(res.status()).toBe(401);
  });

  test('4. 미인증 /api/v2/portal/invoices 요청 시 401 UNAUTHORIZED 응답을 반환해야 한다', async ({ request }) => {
    const res = await request.get('/api/v2/portal/invoices');
    expect(res.status()).toBe(401);
  });

  test('5. 미인증 /api/v2/portal/ledger 요청 시 401 UNAUTHORIZED 응답을 반환해야 한다', async ({ request }) => {
    const res = await request.get('/api/v2/portal/ledger');
    expect(res.status()).toBe(401);
  });

  test('6. 미인증 /api/v2/portal/invites/accept 요청 시 401 UNAUTHORIZED 응답을 반환해야 한다', async ({ request }) => {
    const res = await request.post('/api/v2/portal/invites/accept', {
      data: { token: 'invalid_token_1234' },
    });
    expect(res.status()).toBe(401);
  });

  test('7. 미인증 /api/v2/portal/documents/00000000-0000-0000-0000-000000000000/download 요청 시 401 응답이어야 한다', async ({ request }) => {
    const res = await request.get('/api/v2/portal/documents/00000000-0000-0000-0000-000000000000/download');
    expect(res.status()).toBe(401);
  });
});
