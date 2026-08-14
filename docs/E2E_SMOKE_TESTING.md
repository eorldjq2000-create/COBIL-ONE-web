# E2E Smoke Testing

## Scope

The Playwright smoke suite verifies that the localized public login form is rendered by a running MY-DB deployment. It intentionally does not submit credentials or mutate production/staging data.

The inventory creation scenario remains skipped until a disposable Firebase tenant, a seeded privileged test user, and deterministic cleanup are provisioned. This prevents a test that looks green while it has no safe data-isolation contract.

## Local execution

Run the following command from the project root:

```bash
npm run test:e2e
```

The Playwright configuration starts a local development server automatically unless `E2E_BASE_URL` is provided. It verifies the `/ko/login` route and checks that email, password, and submit controls are visible.

## Staging execution

Set `E2E_BASE_URL` to the URL of a dedicated, non-production deployment. The test runner will use that deployment instead of starting a local server.

```bash
E2E_BASE_URL=https://staging.example.com npm run test:e2e
```

The target must not contain real customer data. Any future credentialed E2E test must use a disposable tenant and a cleanup procedure that is tested independently.

## GitHub Actions

The `e2e-smoke` job runs only when the repository variable `E2E_BASE_URL` is configured. This avoids treating a locally started server with incomplete Firebase configuration as a meaningful CI deployment test.

Before enabling the job, verify that the URL is HTTPS, non-production, reachable from GitHub-hosted runners, and points to a deployment configured without production secrets.
