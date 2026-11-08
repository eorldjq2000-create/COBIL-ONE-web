import { test, expect } from '@playwright/test';
import * as crypto from 'node:crypto';
import { createClient, SupabaseClient, Session } from '@supabase/supabase-js';
import { loadSpikeEnv, loadSeedData, elevateMfaSession, SpikeSeedData } from './spike/auth_helper';

loadSpikeEnv();
const seedData: SpikeSeedData = loadSeedData();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

let supabase: SupabaseClient;
let aal1Session: Session;
let aal2AccessToken: string;
let aal2RefreshToken: string;
let createdContractId: string;

test.describe('PGR12-SPIKEAUTH: Local Supabase Auth & v2 Contract Flow', () => {
  // Ensure the 5 steps run sequentially in a single worker, sharing the authenticated session
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  });

  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  test('1. Supabase-js Password Login & TOTP MFA Elevation (aal1 -> aal2)', async () => {
    // 1-1. Sign in with password (Branch A user)
    const { data: signinData, error: signinError } = await supabase.auth.signInWithPassword({
      email: seedData.userBranchA.email,
      password: seedData.userBranchA.password,
    });

    expect(signinError).toBeNull();
    expect(signinData.session).toBeDefined();
    aal1Session = signinData.session!;
    expect(aal1Session.access_token).toBeTruthy();

    // Verify JWT header uses RS256 asymmetric signing
    const [headerB64] = aal1Session.access_token.split('.');
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    expect(header.alg).toBe('RS256');

    // 1-2. Verify AAL1 payload
    const [, payloadB64] = aal1Session.access_token.split('.');
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    expect(payload.aal).toBe('aal1');

    // 1-3. Elevate session to AAL2 via TOTP MFA
    const mfaData = await elevateMfaSession(supabase, seedData.userBranchA.id);
    expect(mfaData.access_token).toBeTruthy();
    aal2AccessToken = mfaData.access_token;
    aal2RefreshToken = mfaData.refresh_token;

    // Verify elevated token payload has aal2
    const [, mfaPayloadB64] = aal2AccessToken.split('.');
    const mfaPayload = JSON.parse(Buffer.from(mfaPayloadB64, 'base64url').toString('utf8'));
    expect(mfaPayload.aal).toBe('aal2');
  });

  test('2. Screen attempt: navigating to /ko/hr/contracts & v2 GET verification', async ({ page, request }) => {
    // 2-1. Screen Attempt: Open /ko/login
    await page.goto('/ko/login', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/(ko|en)\/login/);

    // Screen Blockage Observation #1: Login form is tied to Firebase Auth
    const emailInput = page.locator('input[type="email"]');
    const passwordInput = page.locator('input[type="password"]');
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();

    // 2-2. Screen Attempt: Navigate directly to /ko/hr/contracts
    // Screen Blockage Observation #2: useRouteProtection redirects unauthenticated users to login
    await page.goto('/ko/hr/contracts', { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/\/login/, { timeout: 15000 });
    expect(page.url()).toMatch(/\/(ko|en)\/login/);

    // Screen Blockage Observation #3: In-depth DOM analysis
    // Even if Supabase token is in localStorage, AuthContext uses Firebase onIdTokenChanged,
    // and SubscriptionGuard blocks rendering when appUser is null.

    // 2-3. Direct v2 API Request with valid Supabase RS256 Bearer Token
    const res = await request.get('/api/v2/r/employment-contracts', {
      headers: {
        Authorization: `Bearer ${aal2AccessToken}`,
        'x-company-id': seedData.companyId,
        'x-branch-id': seedData.branchAId,
      },
    });

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.rows)).toBe(true);
  });

  test('3. Save 1 contract via POST /api/v2/r/employment-contracts with Idempotency-Key', async ({ request }) => {
    const idempotencyKey = crypto.randomUUID();
    const contractPayload = {
      employee_id: seedData.userBranchA.employeeId,
      starts_on: '2026-03-01',
      ends_on: null,
      contract_type: '정규직',
    };

    // 3-1. Initial POST request
    const res = await request.post('/api/v2/r/employment-contracts', {
      headers: {
        Authorization: `Bearer ${aal2AccessToken}`,
        'x-company-id': seedData.companyId,
        'x-branch-id': seedData.branchAId,
        'idempotency-key': idempotencyKey,
        'content-type': 'application/json',
      },
      data: contractPayload,
    });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.id).toBeTruthy();
    expect(Number(body.row_version)).toBe(1);
    createdContractId = body.id;

    // 3-2. Verify Idempotency: exact same POST request with same idempotencyKey returns cached response
    const dupRes = await request.post('/api/v2/r/employment-contracts', {
      headers: {
        Authorization: `Bearer ${aal2AccessToken}`,
        'x-company-id': seedData.companyId,
        'x-branch-id': seedData.branchAId,
        'idempotency-key': idempotencyKey,
        'content-type': 'application/json',
      },
      data: contractPayload,
    });

    expect(dupRes.status()).toBe(201);
    const dupBody = await dupRes.json();
    expect(dupBody.id).toBe(createdContractId);
  });

  test('4. Token expiration simulation & automatic refresh -> re-call GET returns 200', async ({ request }) => {
    // 4-1. Refresh session via Supabase refresh token
    const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession({
      refresh_token: aal2RefreshToken,
    });

    expect(refreshError).toBeNull();
    expect(refreshData.session).toBeDefined();
    const refreshedToken = refreshData.session!.access_token;
    expect(refreshedToken).toBeTruthy();

    // 4-2. Re-call GET with refreshed token
    const res = await request.get('/api/v2/r/employment-contracts', {
      headers: {
        Authorization: `Bearer ${refreshedToken}`,
        'x-company-id': seedData.companyId,
        'x-branch-id': seedData.branchAId,
      },
    });

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.rows)).toBe(true);
    const found = body.rows.some((row: { id: string }) => row.id === createdContractId);
    expect(found).toBe(true);
  });

  test('5. Branch Isolation: Branch A user with Branch B header is rejected with 403', async ({ request }) => {
    // Branch A user attempts to access Branch B resource
    const res = await request.get('/api/v2/r/employment-contracts', {
      headers: {
        Authorization: `Bearer ${aal2AccessToken}`,
        'x-company-id': seedData.companyId,
        'x-branch-id': seedData.branchBId, // Unauthorized branch!
      },
    });

    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });
});
