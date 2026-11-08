import fs from 'node:fs';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const env = dotenv.parse(fs.readFileSync('.env.spike.local'));
const seedData = JSON.parse(fs.readFileSync('scripts/spike/seed_data.json', 'utf8'));

// Set env vars
process.env.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
process.env.SUPABASE_JWKS_URL = env.SUPABASE_JWKS_URL;
process.env.SUPABASE_JWT_ISSUER = env.SUPABASE_JWT_ISSUER;
process.env.SUPABASE_JWT_AUD = env.SUPABASE_JWT_AUD;
process.env.DATABASE_URL = env.DATABASE_URL;
process.env.PG_ADMIN_URL = env.DATABASE_URL;
process.env.PG_APP_URL = env.PG_APP_URL;

async function testContractsRoute() {
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  // 1. Login with userBranchA
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: seedData.userBranchA.email,
    password: seedData.userBranchA.password,
  });
  if (authError) throw authError;

  const token = authData.session.access_token;
  console.log('Got access token for Branch A user.');

  // 2. Call /api/v2/me route directly
  const { GET: getMe } = await import('../../src/app/api/v2/me/route.ts');
  const meReq = new Request('http://localhost:3000/api/v2/me', {
    headers: { authorization: `Bearer ${token}` },
  });
  const meRes = await getMe(meReq);
  const meBody = await meRes.json();
  console.log('/api/v2/me response status:', meRes.status);
  console.log('/api/v2/me response body:', meBody);

  // 3. Call /api/v2/r/employment-contracts GET route
  const { GET: getResource } = await import('../../src/app/api/v2/r/[resource]/route.ts');
  const getReq = new Request('http://localhost:3000/api/v2/r/employment-contracts?limit=50&offset=0', {
    headers: {
      authorization: `Bearer ${token}`,
      'x-company-id': seedData.companyId,
      'x-branch-id': seedData.branchAId,
    },
  });
  const getRes = await getResource(getReq, { params: Promise.resolve({ resource: 'employment-contracts' }) });
  console.log('/api/v2/r/employment-contracts GET status:', getRes.status);
  const getBody = await getRes.json();
  console.log('/api/v2/r/employment-contracts GET body:', getBody);
}

testContractsRoute().catch((err) => {
  console.error('Test contracts route failed:', err);
  process.exit(1);
});
