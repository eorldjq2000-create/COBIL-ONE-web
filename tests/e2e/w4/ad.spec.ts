import { test, expect } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('actual operator login → TOTP → company UUID → context reload → logout', async ({ page }) => {
  const base = process.env.AD_E2E_BASE_URL;
  expect(base, 'AD_E2E_BASE_URL must be an actual local admin server').toBeTruthy();
  expect(base).toBe(process.env.E2E_BASE_URL);
  const url = new URL(base!);
  expect(['127.0.0.1', 'localhost']).toContain(url.hostname);
  const email = process.env.AD_E2E_EMAIL;
  const password = process.env.AD_E2E_PASSWORD;
  const secret = process.env.AD_E2E_TOTP_SECRET;
  const companyId = process.env.AD_E2E_COMPANY_ID;
  expect(Boolean(email && password && secret && companyId), 'local Supabase/PG test credentials required').toBe(true);
  let stage = 'login';
  try {
  await page.goto(`${base}/login`);
  await page.getByLabel('이메일', { exact: true }).fill(email!);
  await page.getByLabel('비밀번호', { exact: true }).fill(password!);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  stage = 'totp';
  const { generateTotpToken } = await import('../../../../apps/admin/src/lib/auth/adminMfa');
  await page.getByLabel('2차 인증 코드', { exact: true }).fill(generateTotpToken(secret!, Math.floor(Date.now() / 30000)));
  await page.getByRole('button', { name: '인증하기', exact: true }).click();
  stage = 'company';
  await page.getByLabel('회사 UUID', { exact: true }).fill(companyId!);
  await page.getByRole('button', { name: '회사 선택', exact: true }).click();
  await expect(page.getByRole('button', { name: '회사 다시 선택' })).toBeVisible();
  stage = 'context-reload';
  const response = await page.request.get(`${base}/api/v2/operator/context?companyId=${companyId}`);
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.company.id === companyId).toBe(true);
  expect(Object.keys(body.company).sort()).toEqual(['code', 'id', 'name', 'status']);
  await page.getByRole('button', { name: '회사 다시 선택' }).click();
  await page.getByLabel('회사 UUID', { exact: true }).fill(companyId!);
  const reloaded = page.waitForResponse((item) => new URL(item.url()).pathname === '/api/v2/operator/context');
  await page.getByRole('button', { name: '회사 선택', exact: true }).click();
  expect((await reloaded).status()).toBe(200);
  await expect(page.getByRole('button', { name: '회사 다시 선택' })).toBeVisible();
  stage = 'logout';
  await page.getByRole('button', { name: '로그아웃', exact: true }).first().click();
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
  expect((await page.request.get(`${base}/api/v2/operator/me`)).status()).toBe(401);
  } catch {
    // Playwright fill 오류의 호출 로그에 비밀번호·TOTP·이메일이 포함되지 않게 한다.
    throw new Error(`AD_E2E_FAILED:${stage}`);
  }
});

test('actual HTTP rejects missing/forged credentials and cross-site session mutation', async ({ request }) => {
  const base = process.env.AD_E2E_BASE_URL;
  expect(base).toBe(process.env.E2E_BASE_URL);
  expect(['127.0.0.1', 'localhost']).toContain(new URL(base!).hostname);
  for (const headers of [{}, { authorization: 'Bearer static-secret' }, { 'x-role': 'admin', 'x-actor': 'system' }]) {
    const response = await request.get(`${base}/api/v2/operator/me`, { headers });
    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toContain('no-store');
    expect(Object.keys(await response.json()).sort()).toEqual(['code', 'error', 'timestamp']);
  }
  const denied = await request.post(`${base}/api/v2/operator/me`, { headers: { origin: 'https://other.test' }, data: {} });
  expect(denied.status()).toBe(403);
  expect(denied.headers()['set-cookie']).toBeUndefined();
});
