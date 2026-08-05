# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.spec.ts >> Authentication Flow >> User can log in and see the dashboard
- Location: tests\e2e\auth.spec.ts:4:7

# Error details

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/login
Call log:
  - navigating to "http://localhost:3000/login", waiting until "load"

```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('Authentication Flow', () => {
  4  |   test('User can log in and see the dashboard', async ({ page }) => {
  5  |     // 1. Visit Login Page
> 6  |     await page.goto('/login');
     |                ^ Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/login
  7  |     
  8  |     // 2. We mock or use a test account
  9  |     // await page.fill('input[type="email"]', 'test@test.com');
  10 |     // await page.fill('input[type="password"]', 'password123');
  11 |     // await page.click('button[type="submit"]');
  12 | 
  13 |     // 3. Wait for navigation to dashboard
  14 |     // await expect(page).toHaveURL(/.*\/dashboard/);
  15 |     
  16 |     // 4. Check if a critical element is visible
  17 |     // const header = page.locator('h1');
  18 |     // await expect(header).toBeVisible();
  19 |   });
  20 | });
  21 | 
```