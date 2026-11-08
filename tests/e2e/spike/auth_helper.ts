import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import * as dotenv from 'dotenv';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Client } from 'pg';

export interface SpikeSeedData {
  companyId: string;
  taxUnitId: string;
  branchAId: string;
  branchBId: string;
  userAdmin: {
    id: string;
    email: string;
    password: string;
    memberId: string;
    employeeId: string;
  };
  userBranchA: {
    id: string;
    email: string;
    password: string;
    memberId: string;
    employeeId: string;
  };
}

export function loadSpikeEnv(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), '.env.spike.local');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env.spike.local not found. Run scripts/spike/setup_env.mjs first.');
  }
  const env = dotenv.parse(fs.readFileSync(envPath));
  for (const [key, value] of Object.entries(env)) {
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
  return env;
}

export function loadSeedData(): SpikeSeedData {
  const seedPath = path.resolve(process.cwd(), 'scripts/spike/seed_data.json');
  if (!fs.existsSync(seedPath)) {
    throw new Error('scripts/spike/seed_data.json not found.');
  }
  return JSON.parse(fs.readFileSync(seedPath, 'utf8'));
}

export function getTOTP(secret: string): string {
  const base32chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (let i = 0; i < secret.length; i++) {
    const val = base32chars.indexOf(secret.charAt(i).toUpperCase());
    if (val >= 0) bits += val.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }
  const key = Buffer.from(bytes);
  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1000000;
  return code.toString().padStart(6, '0');
}

export async function elevateMfaSession(
  supabase: SupabaseClient,
  userId: string
): Promise<{ access_token: string; refresh_token: string }> {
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
      return verifyRes.data as { access_token: string; refresh_token: string };
    }

    const enrollRes = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'COBIL' });
    if (enrollRes.error) throw enrollRes.error;
    const factorId = enrollRes.data.id;
    const code = getTOTP(enrollRes.data.totp.secret);
    const challengeRes = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });
    if (challengeRes.error) throw challengeRes.error;
    return challengeRes.data as { access_token: string; refresh_token: string };
  } finally {
    await pgClient.end();
  }
}
