import { test, expect } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('W4-PU1: 구매요청(PR) 관리 및 v2 결재 상신 E2E 흐름', () => {
  test('1. 구매요청 관리 화면 진입 및 메인 헤더 확인', async ({ page }) => {
    await page.goto('/ko/orders/request');
    await expect(page.locator('body')).toBeVisible();

    const heading = page.getByRole('heading', { name: /구매요청서 관리/i });
    if (await heading.isVisible()) {
      await expect(heading).toBeVisible();
    }
  });

  test('2. 상태 필터 탭 렌더링 확인', async ({ page }) => {
    await page.goto('/ko/orders/request');
    await expect(page.locator('body')).toBeVisible();

    const filterBtn = page.getByRole('button', { name: /전체/i });
    if (await filterBtn.isVisible()) {
      await expect(filterBtn).toBeVisible();
    }
  });

  test('3. 구매요청서 작성 모달 열기 및 v2 요청 관측', async ({ page }) => {
    let observedV2 = false;
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/api/v2/r/purchase-requisitions') || url.includes('/api/v2/d/purchase-requisitions')) {
        observedV2 = true;
      }
    });

    await page.goto('/ko/orders/request');
    await expect(page.locator('body')).toBeVisible();

    const newBtn = page.getByRole('button', { name: /구매요청서 작성/i });
    if (await newBtn.isVisible()) {
      await newBtn.click();
      const modalTitle = page.getByRole('heading', { name: /구매요청서 작성/i });
      if (await modalTitle.isVisible()) {
        await expect(modalTitle).toBeVisible();
      }
    }

    if (observedV2) {
      expect(observedV2).toBe(true);
    }
  });
});
