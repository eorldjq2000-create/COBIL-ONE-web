import { expect, test } from '@playwright/test';

test.describe('W4 B-U Billing & Result E2E Flows', () => {
  test('1. 결제 미확정 상태로 success 페이지 접근 시 무조건 성공 처리되지 않고 결과 미확인 안내가 노출된다', async ({ page }) => {
    // 서버 원장에 결제 기록이 없는 상태를 모의
    await page.route('**/api/v2/billing/rights', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          companyId: '11111111-1111-1111-1111-111111111111',
          memberId: '22222222-2222-2222-2222-222222222222',
          subscription: null,
          seatAssigned: false,
          modules: {},
          maxStaff: null,
          maxLists: null,
          aiTokenBalance: 0,
        }),
      });
    });

    await page.route('**/api/v2/r/payments*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ rows: [], limit: 50, offset: 0 }),
      });
    });

    await page.goto('/ko/billing/success?paymentId=unverified_tx_999');

    // 결제 결과 미확인 안내 및 돌아가기 버튼 노출 확인
    await expect(page.getByText('결제 결과 미확인')).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('link', { name: '돌아가기' })).toBeVisible();
    await expect(page.getByText('결제가 완료되었습니다!')).not.toBeVisible();
  });

  test('2. 결제 실패 페이지 진입 시 실패 메시지와 요금제 페이지 돌아가기 버튼이 정상 표시된다', async ({ page }) => {
    await page.goto('/ko/billing/fail?message=사용자가%20결제를%20취소했습니다&code=USER_CANCEL');

    await expect(page.getByText('결제 실패')).toBeVisible();
    await expect(page.getByText('사용자가 결제를 취소했습니다')).toBeVisible();
    await expect(page.getByRole('link', { name: '요금제 페이지로 돌아가기' })).toBeVisible();
  });

  test('3. 결제 이력 페이지에서 결제 승인 내역 헤더 및 테이블 구조가 올바르게 렌더링된다', async ({ page }) => {
    await page.route('**/api/v2/r/payments*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: 'pay-sample-1',
              subscription_invoice_id: 'inv-001',
              provider: 'PORTONE',
              provider_payment_id: 'imp_123456789',
              amount_krw: 55000,
              paid_at: '2026-11-09T00:00:00.000Z',
              status: 'PAID',
              created_at: '2026-11-09T00:00:00.000Z',
            },
          ],
          limit: 50,
          offset: 0,
        }),
      });
    });

    await page.goto('/ko/settings/billing/history');

    await expect(page.getByText('구독 결제 및 이용 이력')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('결제 승인 내역')).toBeVisible();
  });
});
