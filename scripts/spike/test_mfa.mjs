import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const env = dotenv.parse(fs.readFileSync('.env.spike.local'));
const seedData = JSON.parse(fs.readFileSync('scripts/spike/seed_data.json', 'utf8'));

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

async function testMFA() {
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  // 1. Sign in with password
  const { data: signinData, error: signinError } = await supabase.auth.signInWithPassword({
    email: seedData.userBranchA.email,
    password: seedData.userBranchA.password,
  });
  if (signinError) throw signinError;
  console.log('Signed in. Current aal:', signinData.session.user.app_metadata);

  // 2. Check enrolled factors
  const { data: factorsData, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) throw factorsError;
  console.log('Enrolled factors count:', factorsData.all.length);

  let factorId;
  let totpSecret;

  const verifiedFactor = factorsData.totp.find((f) => f.status === 'verified');
  if (verifiedFactor) {
    console.log('Found already verified factor:', verifiedFactor.id);
    factorId = verifiedFactor.id;
  } else {
    // Enroll new TOTP
    const enrollRes = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'COBIL' });
    if (enrollRes.error) throw enrollRes.error;
    factorId = enrollRes.data.id;
    totpSecret = enrollRes.data.totp.secret;
    console.log('Enrolled factor id:', factorId);

    const code = getTOTP(totpSecret);
    const challengeRes = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });
    if (challengeRes.error) throw challengeRes.error;
    console.log('Verified MFA! New session aal:', challengeRes.data);
  }

  // Challenge and verify to elevate session to aal2 if needed
  const challenge = await supabase.auth.mfa.challenge({ factorId });
  if (challenge.error) throw challenge.error;
  // If totpSecret not available from enroll, we need the secret or can unenroll
  console.log('MFA flow ready.');
}

testMFA().catch((err) => {
  console.error('MFA test failed:', err);
  process.exit(1);
});
