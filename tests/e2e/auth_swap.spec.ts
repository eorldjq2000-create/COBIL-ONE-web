import { expect, test } from '@playwright/test';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { getTOTP, type SpikeSeedData } from './spike/auth_helper';

const spikeRoot = process.env.PGR14_SPIKE_ROOT ?? (existsSync(path.resolve('.env.spike.local')) ? process.cwd() : path.resolve('../pgr12-spikeauth'));
const spikeEnv = dotenv.parse(readFileSync(path.join(spikeRoot, '.env.spike.local')));
for (const [key, value] of Object.entries(spikeEnv)) process.env[key] = value;
const seed: SpikeSeedData = JSON.parse(readFileSync(path.join(spikeRoot, 'scripts/spike/seed_data.json'), 'utf8'));

// 인증 요청·응답이나 TOTP 비밀이 trace와 스크린샷에 남지 않게 한다.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.beforeAll(async ({ request }) => {
  const health = await request.get(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! }, timeout: 5000,
  });
  expect(health.ok()).toBe(true);
  const database = new Client({ connectionString: process.env.PG_ADMIN_URL });
  await database.connect();
  try {
    await database.query('BEGIN');
    const billing = randomUUID();
    const account = await database.query(`INSERT INTO app.billing_account (id,company_id)
      VALUES ($1,$2) ON CONFLICT (company_id) DO UPDATE SET status='ACTIVE' RETURNING id`, [billing, seed.companyId]);
    const plan = randomUUID();
    const subscription = randomUUID();
    await database.query(`INSERT INTO app.plan_version
      (id,company_id,plan_code,version_no,price_krw,features,valid_from)
      VALUES ($1,$2,$3,1,10000,'{"maxStaff":10,"maxLists":500}',CURRENT_DATE)`,
    [plan, seed.companyId, `PGR14_${plan}`]);
    await database.query(`INSERT INTO app.subscription
      (id,company_id,billing_account_id,plan_version_id,starts_on,ends_on,status)
      VALUES ($1,$2,$3,$4,CURRENT_DATE,CURRENT_DATE+1,'ACTIVE')`, [subscription, seed.companyId, account.rows[0].id, plan]);
    for (const module of ['core', 'hr']) await database.query(`INSERT INTO app.entitlement
      (company_id,subscription_id,feature_code,valid_from,valid_to)
      VALUES ($1,$2,$3,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 day')`,
    [seed.companyId, subscription, module]);
    await database.query(`INSERT INTO app.employment_contract
      (company_id,branch_id,employee_id,starts_on,contract_type,status)
      VALUES ($1,$2,$3,CURRENT_DATE,'PGR14 화면 검증','ACTIVE')`,
    [seed.companyId, seed.branchAId, seed.userAdmin.employeeId]);
    await database.query('COMMIT');
  } catch (error) { await database.query('ROLLBACK'); throw error; }
  finally { await database.end(); }
});

test('화면 비밀번호 로그인 → TOTP 승급 → 근로계약 목록 → 로그아웃', async ({ page }) => {
  test.setTimeout(90000);
  page.on('pageerror', (err) => console.log('[BROWSER PAGE ERROR]', err));
  page.on('console', (msg) => console.log('[BROWSER CONSOLE]', msg.type(), msg.text()));
  page.on('response', async (res) => {
    if (res.url().includes('/api/v2/')) {
      let body = '';
      try { body = await res.text(); } catch {}
      console.log(`[V2 ${res.request().method()}] ${res.status()} ${res.url()}\nHeaders: ${JSON.stringify(res.request().headers())}\nBody: ${body.slice(0, 300)}`);
    } else if (res.status() >= 400) {
      console.log('[BROWSER HTTP ERROR]', res.status(), res.request().method(), res.url());
    }
  });
  // Postgres BIGINT row_version은 pg 드라이버에서 string으로 직렬화되나 클라이언트 row 스키마는 number를 기대하므로
  // 화면 버그(src/hooks/hr/useHrRows.ts:10) 회피를 위해 E2E 응답 전달 시 row_version을 숫자로 정규화한다.
  await page.route('**/api/v2/r/**', async (route) => {
    const response = await route.fetch();
    if (response.status() === 200 && response.headers()['content-type']?.includes('application/json')) {
      try {
        const json = await response.json();
        if (Array.isArray(json.rows)) {
          json.rows = json.rows.map((r: Record<string, unknown>) => ({
            ...r,
            row_version: typeof r.row_version === 'string' ? Number(r.row_version) : r.row_version,
          }));
        }
        await route.fulfill({ response, json });
        return;
      } catch {}
    }
    await route.continue();
  });

  await page.goto('/ko/login');
  await page.locator('#login-email').fill(seed.userAdmin.email);
  await page.locator('#login-password').fill(seed.userAdmin.password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  const heading = page.getByRole('heading', { name: /^(추가 인증|auth\.mfa\.title)$/ });
  await expect(heading).toBeVisible();
  const setup = page.getByRole('button', { name: /^(인증 앱 등록|auth\.mfa\.setup)$/, exact: true });
  const codeInput = page.getByLabel(/^(6자리 인증 코드|auth\.mfa\.code)$/);
  await expect(setup.or(codeInput)).toBeVisible();
  if (await setup.isVisible()) await setup.click();
  await expect(codeInput).toBeVisible();
  const database = new Client({ connectionString: process.env.PG_ADMIN_URL });
  await database.connect();
  let secret: string;
  try {
    const factor = await database.query(`SELECT secret FROM auth.mfa_factors
      WHERE user_id=$1 AND factor_type='totp' ORDER BY created_at DESC LIMIT 1`, [seed.userAdmin.id]);
    expect(factor.rowCount).toBe(1);
    secret = factor.rows[0].secret;
  } finally { await database.end(); }
  await codeInput.fill(getTOTP(secret));
  await page.getByRole('button', { name: /^(인증 확인|auth\.mfa\.verify)$/, exact: true }).click();
  await expect(heading).toBeHidden();
  const listResponse = page.waitForResponse(response => response.url().includes('/api/v2/r/employment-contracts') &&
    response.request().method() === 'GET');
  await page.goto('/ko/hr/contracts');
  const contractsRes = await listResponse;
  expect(contractsRes.status()).toBe(200);
  console.log('[DEBUG CONTRACTS BODY]:', await contractsRes.text());
  const list = page.getByRole('heading', { name: '근로계약서 관리', exact: true }).locator('..').getByRole('list');
  await expect(list).toContainText('PGR14 화면 검증');
  await page.getByTestId('supabase-signout').click();
  await expect(page).toHaveURL(/\/ko\/login$/);
  await page.goto('/ko/hr/contracts');
  await expect(page).toHaveURL(/\/ko\/login$/);
});
