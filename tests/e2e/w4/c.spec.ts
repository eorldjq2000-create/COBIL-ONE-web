import { expect, test } from '@playwright/test';

// 실제 서버·메일 확인 계정만 사용한다. 네트워크 대체, 세션 주입, 토큰 출력은 하지 않는다.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
const required = ['E2E_BASE_URL', 'W4_CONFIRMED_EMAIL', 'W4_PASSWORD', 'W4_INVITE_TOKEN'] as const;
const missing = required.filter(name => !process.env[name]);
if (missing.length) throw new Error(`W4 실제 인증 환경 미설정: ${missing.join(', ')}. 전체 관통 검증은 차단됨.`);
const base = new URL(process.env.E2E_BASE_URL!);
if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(base.hostname)) {
  throw new Error('W4 시험은 로컬 앱·Supabase 시험 환경에서만 실행해야 합니다.');
}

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

// 가입/메일 수신·최초 회사·지점·민감 업무/MFA·발주 저장·만료 갱신 관통은 미완료다.
// 현재 발주 셸은 owns 밖 usePurchaseOrders.ts의 Firebase/v1 경로를 사용한다.
// 이 시험의 성공만으로 PLAN.md의 전체 E2E 수용 조건을 충족했다고 판정하지 않는다.
