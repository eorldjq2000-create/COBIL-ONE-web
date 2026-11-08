import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const { Client } = pg;

const env = dotenv.parse(fs.readFileSync('.env.spike.local'));
const seedData = JSON.parse(fs.readFileSync('scripts/spike/seed_data.json', 'utf8'));

process.env.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
process.env.SUPABASE_JWKS_URL = env.SUPABASE_JWKS_URL;
process.env.SUPABASE_JWT_ISSUER = env.SUPABASE_JWT_ISSUER;
process.env.SUPABASE_JWT_AUD = env.SUPABASE_JWT_AUD;
process.env.DATABASE_URL = env.DATABASE_URL;
process.env.PG_APP_URL = env.PG_APP_URL;

function getTOTP(secret) {
  const base32chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (let i = 0; i < secret.length; i++) {
    const val = base32chars.indexOf(secret.charAt(i).toUpperCase());
    if (val >= 0) bits += val.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substr(i, 8), 2));
  }
  const key = Buffer.from(bytes);
  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = ((hmac[offset] & 0x7f) << 24 | (hmac[offset + 1] & 0xff) << 16 | (hmac[offset + 2] & 0xff) << 8 | (hmac[offset + 3] & 0xff)) % 1000000;
  return code.toString().padStart(6, '0');
}

async function getOrEnrollTOTP(supabase, userId) {
  const pgClient = new Client({
    host: '127.0.0.1',
    port: 54322,
    user: 'postgres',
    password: 'postgres',
    database: 'postgres',
  });
  await pgClient.connect();
  try {
    const res = await pgClient.query(
      `SELECT id, secret, status FROM auth.mfa_factors WHERE user_id = $1 AND factor_type = 'totp'`,
      [userId]
    );
    if (res.rows.length > 0 && res.rows[0].status === 'verified') {
      const factor = res.rows[0];
      const challenge = await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (challenge.error) throw challenge.error;
      const code = getTOTP(factor.secret);
      const verifyRes = await supabase.auth.mfa.verify({
        factorId: factor.id,
        challengeId: challenge.data.id,
        code,
      });
      if (verifyRes.error) throw verifyRes.error;
      return verifyRes.data;
    }

    // Enroll fresh
    const enrollRes = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'COBIL' });
    if (enrollRes.error) throw enrollRes.error;
    const factorId = enrollRes.data.id;
    const code = getTOTP(enrollRes.data.totp.secret);
    const challengeRes = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });
    if (challengeRes.error) throw challengeRes.error;
    return challengeRes.data;
  } finally {
    await pgClient.end();
  }
}

async function run() {
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  // 1. Password login (aal1)
  const { data: signinData, error: signinError } = await supabase.auth.signInWithPassword({
    email: seedData.userBranchA.email,
    password: seedData.userBranchA.password,
  });
  if (signinError) throw signinError;

  const aal1Token = signinData.session.access_token;
  console.log('1. Password login successful (aal1).');

  const { GET: getResource, POST: postResource } = await import('../../src/app/api/v2/r/[resource]/route.ts');

  // Test 1-A: aal1 token against employment-contracts (should be 403 MFA_REQUIRED)
  console.log('Testing aal1 token against employment-contracts...');
  const aal1Req = new Request('http://localhost:3000/api/v2/r/employment-contracts', {
    headers: {
      authorization: `Bearer ${aal1Token}`,
      'x-company-id': seedData.companyId,
      'x-branch-id': seedData.branchAId,
    },
  });
  const aal1Res = await getResource(aal1Req, { params: Promise.resolve({ resource: 'employment-contracts' }) });
  console.log('aal1 GET status (expected 403):', aal1Res.status);
  const aal1Body = await aal1Res.json();
  console.log('aal1 GET body:', aal1Body);

  // 2. Elevate session to aal2 via TOTP
  const mfaSession = await getOrEnrollTOTP(supabase, seedData.userBranchA.id);
  const aal2Token = mfaSession.access_token;
  console.log('2. MFA Verified, upgraded to aal2 token.');

  // 3. Call GET /api/v2/r/employment-contracts with aal2Token & branch A (should be 200 OK)
  console.log('Testing aal2 token GET /api/v2/r/employment-contracts with branch A...');
  const aal2GetReq = new Request('http://localhost:3000/api/v2/r/employment-contracts', {
    headers: {
      authorization: `Bearer ${aal2Token}`,
      'x-company-id': seedData.companyId,
      'x-branch-id': seedData.branchAId,
    },
  });
  const aal2GetRes = await getResource(aal2GetReq, { params: Promise.resolve({ resource: 'employment-contracts' }) });
  console.log('aal2 GET status (expected 200):', aal2GetRes.status);
  const aal2GetBody = await aal2GetRes.json();
  console.log('aal2 GET body rows count:', aal2GetBody.rows?.length);

  // 4. Call POST /api/v2/r/employment-contracts with aal2Token, branch A, and Idempotency-Key
  console.log('Testing aal2 token POST /api/v2/r/employment-contracts (save contract)...');
  const contractBody = {
    employee_id: seedData.userBranchA.employeeId,
    starts_on: '2026-03-01',
    ends_on: null,
    contract_type: '정규직',
  };
  const idempotencyKey = crypto.randomUUID();
  const postReq = new Request('http://localhost:3000/api/v2/r/employment-contracts', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${aal2Token}`,
      'x-company-id': seedData.companyId,
      'x-branch-id': seedData.branchAId,
      'idempotency-key': idempotencyKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify(contractBody),
  });
  const postRes = await postResource(postReq, { params: Promise.resolve({ resource: 'employment-contracts' }) });
  console.log('POST status (expected 201):', postRes.status);
  const postResultBody = await postRes.json();
  console.log('POST body:', postResultBody);

  // 5. Test token refresh
  console.log('Testing token refresh via refresh_token...');
  const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession({
    refresh_token: mfaSession.refresh_token,
  });
  if (refreshError) throw refreshError;
  const refreshedToken = refreshData.session.access_token;
  console.log('Token refreshed successfully! New token obtained.');

  // Test re-calling API with refreshed token
  const refreshedGetReq = new Request('http://localhost:3000/api/v2/r/employment-contracts', {
    headers: {
      authorization: `Bearer ${refreshedToken}`,
      'x-company-id': seedData.companyId,
      'x-branch-id': seedData.branchAId,
    },
  });
  const refreshedGetRes = await getResource(refreshedGetReq, { params: Promise.resolve({ resource: 'employment-contracts' }) });
  console.log('Refreshed token GET status (expected 200):', refreshedGetRes.status);
  const refreshedBody = await refreshedGetRes.json();
  console.log('Refreshed token GET count:', refreshedBody.rows?.length);

  // 6. Test Branch Isolation: User Branch A requesting with Branch B header (should be 403)
  console.log('Testing Branch Isolation (User Branch A requesting with Branch B header)...');
  const branchBIsoReq = new Request('http://localhost:3000/api/v2/r/employment-contracts', {
    headers: {
      authorization: `Bearer ${refreshedToken}`,
      'x-company-id': seedData.companyId,
      'x-branch-id': seedData.branchBId, // Branch B header!
    },
  });
  const branchBRes = await getResource(branchBIsoReq, { params: Promise.resolve({ resource: 'employment-contracts' }) });
  console.log('Branch B access status (expected 403):', branchBRes.status);
  const branchBBody = await branchBRes.json();
  console.log('Branch B access error body:', branchBBody);
}

run().catch((err) => {
  console.error('Run failed:', err);
  process.exit(1);
});
