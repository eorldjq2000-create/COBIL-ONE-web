import { expect, test, type Route, type Page } from '@playwright/test';

const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

async function guard(route: Route, method: string): Promise<boolean> {
  const req = route.request();
  const isMe = req.url().includes('/api/v2/me');
  if (req.method() !== method || (!isMe && req.headers()['x-company-id'] !== companyId)) {
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'GUARD_REJECTED' }) });
    return false;
  }
  return true;
}

async function setupRoutes(page: Page, ntsStatus = 200) {
  await page.route('**/api/v2/me', async (r) => {
    if (!await guard(r, 'GET')) return;
    await r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        authUserId: userId, isPlatformOperator: false, operatorMfaOk: true, aal: 'aal1', requiresMfa: false,
        memberships: [{ companyId, memberId: userId, membershipId: 'mem-1', status: 'ACTIVE', validFrom: '2026-01-01', validTo: null }],
        companies: [{ id: companyId, code: 'COMP_TEST', name: '테스트 회사', memberId: userId }],
        currentCompanyId: companyId,
        profile: {
          company: { id: companyId, code: 'COMP_TEST', name: '테스트 회사', status: 'ACTIVE' },
          member: { id: userId, name: '기안자', status: 'ACTIVE' },
          grade: { code: 'G1', name: '대표', rank: 100 }, employee: null, companyWide: true, seatAssigned: true,
          branches: [], permissions: [{ action: 'write', resource: 'purchase', scope: 'COMPANY', scopeId: null }],
          subscription: { id: 'sub-1', status: 'ACTIVE', planCode: 'COMPANY_10', startsOn: '2026-01-01', endsOn: null, paymentStatus: 'PAID', maxStaff: 50, maxLists: 1000, modules: { scm: { status: 'ACTIVE', expiresAt: null } } },
          aiTokenBalance: 100, settings: {},
        },
      }),
    });
  });
  await page.route('**/api/v2/hr/employees', async (r) => {
    if (!await guard(r, 'GET')) return;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [{ id: 'emp-1', name: '이결재', rank: '부장', branch: '본사' }] }) });
  });
  await page.route('**/api/v2/r/price-lists*', async (r) => {
    if (!await guard(r, 'GET')) return;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [] }) });
  });
  await page.route('**/api/v2/r/price-rules*', async (r) => {
    if (!await guard(r, 'GET')) return;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [] }) });
  });
  await page.route('**/api/external-apis/nts', async (r) => {
    if (ntsStatus !== 200) {
      await r.fulfill({ status: ntsStatus, contentType: 'application/json', body: JSON.stringify({ error: 'NTS_FAIL' }) });
      return;
    }
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ b_stt: '계속사업자' }] }) });
  });
}

async function openForm(page: Page) {
  await page.goto(`${base}/ko/orders/purchase-orders`);
  const addBtn = page.getByRole('button', { name: /신규 구매\/발주 기안|신규 구매/ });
  if (await addBtn.isVisible({ timeout: 5000 }).catch(() => false)) await addBtn.click();
}

test.describe('W4 Purchase Order Form E2E Flow', () => {
  test('1. 정상 제출: 공급처·품목·수량(5) 입력 후 기안 상신 성공', async ({ page }) => {
    let createPoCallCount = 0;
    let postLines: any[] = [];
    await setupRoutes(page, 200);
    await page.route('**/api/v2/d/purchase-orders', async (r) => {
      if (!await guard(r, 'POST')) return;
      createPoCallCount++;
      const body = r.request().postDataJSON() || {};
      postLines = body.lines || [];
      await r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ header: { id: 'po-1', po_number: 'PO-20261110-0001' }, lines: postLines }) });
    });

    await openForm(page);
    await page.locator('#purchaseorderform-select-1').selectOption({ index: 1 });
    await page.locator('#purchaseorderform-input-2').fill('2026-11-20');
    await page.getByPlaceholder('자재명 입력').fill('표준 볼트');
    await page.getByPlaceholder('SKU 코드').fill('SKU-BOLT-01');
    await page.locator('input[type="number"]').first().fill('5');
    await page.getByRole('button', { name: /발주 기안서 결재 상신/ }).click();

    await expect(page.getByText('발주서가 성공적으로 등록되었습니다.')).toBeVisible({ timeout: 5000 });
    expect(createPoCallCount).toBe(1);
    expect(postLines.length).toBe(1);
    expect(postLines[0].quantity).toBe(5);
  });

  test('2. 수량 0 유효성 오류: 상신 차단 및 오류 문구 노출', async ({ page }) => {
    let createPoCallCount = 0;
    await setupRoutes(page, 200);
    await page.route('**/api/v2/d/purchase-orders', async (r) => {
      if (!await guard(r, 'POST')) return;
      createPoCallCount++;
      await r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ header: { id: 'po-2' }, lines: [] }) });
    });

    await openForm(page);
    await page.locator('#purchaseorderform-select-1').selectOption({ index: 1 });
    await page.locator('#purchaseorderform-input-2').fill('2026-11-20');
    await page.getByPlaceholder('자재명 입력').fill('표준 볼트');
    await page.getByPlaceholder('SKU 코드').fill('SKU-BOLT-01');
    await page.locator('input[type="number"]').first().fill('0');
    await page.getByRole('button', { name: /발주 기안서 결재 상신/ }).click();

    await expect(page.getByText('수량은 1개 이상이어야 합니다.')).toBeVisible({ timeout: 5000 });
    expect(createPoCallCount).toBe(0);
  });

  test('3. 국세청 NTS 500 장애 시 경고 배너 표시 및 정상 상신 허용', async ({ page }) => {
    let createPoCallCount = 0;
    await setupRoutes(page, 500);
    await page.route('**/api/v2/d/purchase-orders', async (r) => {
      if (!await guard(r, 'POST')) return;
      createPoCallCount++;
      await r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ header: { id: 'po-3', po_number: 'PO-20261110-0003' }, lines: [] }) });
    });

    await openForm(page);
    await page.locator('#purchaseorderform-select-1').selectOption({ index: 1 });
    await expect(page.getByText(/국세청 실시간 상태 조회 불가|휴업 거래처 확인 필요/)).toBeVisible({ timeout: 5000 });

    await page.locator('#purchaseorderform-input-2').fill('2026-11-20');
    await page.getByPlaceholder('자재명 입력').fill('표준 볼트');
    await page.getByPlaceholder('SKU 코드').fill('SKU-BOLT-01');
    await page.locator('input[type="number"]').first().fill('5');
    await page.getByRole('button', { name: /발주 기안서 결재 상신/ }).click();

    await expect(page.getByText('발주서가 성공적으로 등록되었습니다.')).toBeVisible({ timeout: 5000 });
    expect(createPoCallCount).toBe(1);
  });
});
