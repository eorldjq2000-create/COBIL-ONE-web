import fs from 'node:fs';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import * as jose from 'jose';

const env = dotenv.parse(fs.readFileSync('.env.spike.local'));
const seedData = JSON.parse(fs.readFileSync('scripts/spike/seed_data.json', 'utf8'));

// Set process.env for verifyAccessToken
process.env.SUPABASE_JWKS_URL = env.SUPABASE_JWKS_URL;
process.env.SUPABASE_JWT_ISSUER = env.SUPABASE_JWT_ISSUER;
process.env.SUPABASE_JWT_AUD = env.SUPABASE_JWT_AUD;

async function testAuthPipeline() {
  console.log('Testing Supabase password login & token generation...');
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  const { data, error } = await supabase.auth.signInWithPassword({
    email: seedData.userBranchA.email,
    password: seedData.userBranchA.password,
  });

  if (error) {
    throw new Error(`Login failed: ${error.message}`);
  }

  const token = data.session.access_token;
  console.log('Login succeeded! Access Token obtained.');

  const decodedHeader = jose.decodeProtectedHeader(token);
  const decodedPayload = jose.decodeJwt(token);
  console.log('Token Header:', decodedHeader);
  console.log('Token Payload (selected fields):', {
    iss: decodedPayload.iss,
    sub: decodedPayload.sub,
    aud: decodedPayload.aud,
    exp: decodedPayload.exp,
    email: decodedPayload.email,
  });

  // Now verify with verifyAccessToken from src/server/auth/verifyAccessToken.ts
  const { verifyAccessToken } = await import('../../src/server/auth/verifyAccessToken.ts');
  const verifiedUser = await verifyAccessToken(token);
  console.log('Token verified successfully via verifyAccessToken!', {
    id: verifiedUser.id,
    email: verifiedUser.email,
  });

  return { token, verifiedUser };
}

testAuthPipeline().catch((err) => {
  console.error('Test auth pipeline failed:', err);
  process.exit(1);
});
