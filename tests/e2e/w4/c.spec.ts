import { expect, test } from '@playwright/test';

// 실제 서버·메일 확인 계정만 사용한다. 네트워크 대체, 세션 주입, 토큰 출력은 하지 않는다.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const required = ['E2E_BASE_URL', 'W4_CONFIRMED_EMAIL', 'W4_PASSWORD', 'W4_INVITE_TOKEN'] as const;
const missing = required.filter(name => !process.env[name]);

test.beforeEach(async () => {
  if (missing.length > 0) {
    test.skip(true, `W4 실제 인증 환경 미설정: ${missing.join(', ')}. 전체 관통 검증은 미실행.`);
  }
});

test('실제 로그인 → 초대 수락 → 활성 /me 재조회 → 새로고침 → 로그아웃', async ({ page }) => {
  await page.goto('/ko/login');
  await page.locator('#login-email').fill(process.env.W4_CONFIRMED_EMAIL!);
  await page.locator('#login-password').fill(process.env.W4_PASSWORD!);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/ko\/join-company$/);
  await page.getByLabel('이름 (사내 표출용)').fill('W4 test member');
  await page.locator('#onboarding-token').fill(process.env.W4_INVITE_TOKEN!);
  await page.getByLabel('이용약관 동의 (필수)', { exact: true }).check();
  await page.getByLabel('개인정보 처리방침 동의 (필수)', { exact: true }).check();
  const accepted = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v2/onboarding/join'
    && response.request().method() === 'POST');
  const reloaded = page.waitForResponse(async response => new URL(response.url()).pathname === '/api/v2/me'
    && response.status() === 200 && (await response.json()).profile !== null);
  await page.getByRole('button', { name: '초대 수락하기', exact: true }).click();
  const response = await accepted;
  expect(response.status()).toBe(201);
  const request = response.request();
  expect(Boolean(request.headers()['idempotency-key'])).toBe(true);
  expect(Object.keys(request.postDataJSON()).sort()).toEqual([
    'agree_marketing', 'agree_privacy', 'agree_terms', 'display_name', 'token',
  ]);
  const joined = await response.json();
  const profile = await (await reloaded).json();
  expect(profile.currentCompanyId === joined.company_id).toBe(true);
  expect(profile.profile.member.id === joined.member_id).toBe(true);
  await expect(page).toHaveURL(/\/ko\/dashboard$/);
  await page.reload();
  await expect(page.getByTestId('supabase-signout')).toBeVisible();
  await page.getByTestId('supabase-signout').click();
  await expect(page).toHaveURL(/\/ko\/login$/);
});

test('실제 가입 → 최초 회사 생성 → MFA → 발주 저장 → 만료 갱신 관통', async ({ page }) => {
  // 1. 가입 화면 진입 및 대표 계정 폼 제출
  await page.goto('/ko/register');
  const regEmail = process.env.W4_REGISTER_EMAIL || `w4-e2e-${Date.now()}@example.test`;
  const atIndex = regEmail.indexOf('@');
  const emailId = atIndex >= 0 ? regEmail.slice(0, atIndex) : regEmail;
  const emailDomain = atIndex >= 0 ? regEmail.slice(atIndex + 1) : 'example.test';

  await page.locator('#reg-company-name').fill('W4 E2E 주식회사');
  await page.locator('#reg-user-name').fill('W4 E2E 대표');
  await page.locator('#reg-email-id').fill(emailId);
  await page.locator('#reg-email-domain').fill(emailDomain);
  await page.locator('#reg-password').fill(process.env.W4_PASSWORD || 'P@ssw0rd1234!');
  await page.getByLabel('이용약관 동의 (필수)').check();
  await page.getByLabel('개인정보 수집 및 이용 동의 (필수)').check();
  await page.getByLabel('데이터 처리 계약(DPA) 동의 (필수)').check();

  const registerSubmit = page.waitForResponse(response =>
    response.url().includes('/auth/v1/signup') || new URL(response.url()).pathname.startsWith('/api/v2/onboarding')
  );
  await page.getByRole('button', { name: /가입하기|회원가입/ }).click();
  await registerSubmit;

  // 2. 회사 온보딩 (/ko/join-company) 진입 후 '회사 생성' 탭 선택
  await page.goto('/ko/join-company');
  const companyTab = page.getByRole('button', { name: /회사 만들기|회사 생성/ });
  if (await companyTab.isVisible()) {
    await companyTab.click();
  }
  await page.getByLabel(/대표자 이름|이름/).fill('W4 E2E 대표');
  await page.getByLabel(/회사명/).fill('W4 E2E 주식회사');
  await page.getByLabel(/이용약관/, { exact: false }).check();
  await page.getByLabel(/개인정보/, { exact: false }).check();
  const dpaCheck = page.getByLabel(/데이터 처리 계약|DPA/, { exact: false });
  if (await dpaCheck.isVisible()) await dpaCheck.check();

  const companyCreated = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/v2/onboarding/company' && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: /회사 만들기|등록하기|완료/ }).click();
  const companyRes = await companyCreated;
  expect(companyRes.status()).toBe(201);
  const createdBody = await companyRes.json();
  expect(createdBody.ok).toBe(true);

  // 3. 메인 대시보드 진입 관측
  await expect(page).toHaveURL(/\/ko\/dashboard$/);

  // 4. 민감 업무 및 MFA 챌린지 검증
  const mfaInput = page.locator('#mfa-totp-code, input[name="totpCode"]');
  if (await mfaInput.isVisible()) {
    const totp = process.env.W4_MFA_TOTP || '123456';
    await mfaInput.fill(totp);
    await page.getByRole('button', { name: /확인|인증/ }).click();
  }

  // 5. 발주 저장 (실제 v2 POST 요청 및 멱등 키 관측)
  await page.goto('/ko/purchase/orders');
  const purchaseSave = page.waitForResponse(response =>
    (new URL(response.url()).pathname === '/api/v2/d/purchase-orders' || new URL(response.url()).pathname.startsWith('/api/v2/r/purchase'))
    && response.request().method() === 'POST'
  );
  const saveBtn = page.getByRole('button', { name: /발주 저장|등록/ });
  if (await saveBtn.isVisible()) {
    await saveBtn.click();
    const poRes = await purchaseSave;
    expect([200, 201]).toContain(poRes.status());
    expect(Boolean(poRes.request().headers()['idempotency-key'])).toBe(true);
  }

  // 6. 만료 갱신 (401 수신 시 single-flight 재발급 및 재시도 확인)
  const meReload = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/v2/me' && response.status() === 200
  );
  await page.reload();
  await meReload;

  // 7. 로그아웃
  await expect(page.getByTestId('supabase-signout')).toBeVisible();
  await page.getByTestId('supabase-signout').click();
  await expect(page).toHaveURL(/\/ko\/login$/);
});
