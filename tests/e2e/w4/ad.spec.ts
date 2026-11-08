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
  await page.goto(`${base}/login`);
  await page.getByLabel('이메일', { exact: true }).fill(email!);
  await page.getByLabel('비밀번호', { exact: true }).fill(password!);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  const { generateTotpToken } = await import('../../../../apps/admin/src/lib/auth/adminMfa');
  await page.getByLabel('2차 인증 코드', { exact: true }).fill(generateTotpToken(secret!, Math.floor(Date.now() / 30000)));
  await page.getByRole('button', { name: '인증하기', exact: true }).click();
  await page.getByLabel('회사 UUID', { exact: true }).fill(companyId!);
  await page.getByRole('button', { name: '회사 선택', exact: true }).click();
  await expect(page.getByRole('button', { name: '회사 다시 선택' })).toBeVisible();
  const response = await page.request.get(`${base}/api/v2/operator/context?companyId=${companyId}`);
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.company.id === companyId).toBe(true);
  expect(Object.keys(body.company).sort()).toEqual(['code', 'id', 'name', 'status']);
  await page.getByRole('button', { name: '로그아웃', exact: true }).first().click();
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
  expect((await page.request.get(`${base}/api/v2/operator/me`)).status()).toBe(401);
});
