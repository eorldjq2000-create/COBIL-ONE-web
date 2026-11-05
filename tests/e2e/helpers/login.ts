import { Page, expect } from '@playwright/test';
import { generateTotpToken } from '../../../src/lib/totp';

export const DETERMINISTIC_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

export function generateTOTP(secret: string = DETERMINISTIC_TOTP_SECRET): string {
  const counter = Math.floor(Date.now() / 1000 / 30);
  return generateTotpToken(secret, counter);
}

export interface LoginOptions {
  email: string;
  password?: string;
  totpSecret?: string;
  targetUrl?: string;
}

export async function loginWithMfa(page: Page, options: LoginOptions): Promise<void> {
  const target = options.targetUrl || '/ko/login';
  await page.goto(target);
  await expect(page).toHaveURL(/\/ko\/login/);

  const emailInput = page.locator('input[type="email"]');
  const passwordInput = page.locator('input[type="password"]');
  const submitButton = page.locator('button[type="submit"]');

  await expect(emailInput).toBeVisible();
  await emailInput.fill(options.email);
  await passwordInput.fill(options.password || 'Password123!@#');
  await submitButton.click();

  const mfaInput = page.locator('input[placeholder="123456"]');
  const isMfaNeeded = await mfaInput
    .waitFor({ state: 'visible', timeout: 8000 })
    .then(() => true)
    .catch(() => false);

  if (isMfaNeeded) {
    const totpCode = generateTOTP(options.totpSecret || DETERMINISTIC_TOTP_SECRET);
    await mfaInput.fill(totpCode);
    const mfaSubmit = page.locator('button[type="submit"]').last();
    await mfaSubmit.click();
  }

  await expect(page).toHaveURL(/\/(ko|en|ja|zh|vi)\/dashboard/, { timeout: 20000 });
}
