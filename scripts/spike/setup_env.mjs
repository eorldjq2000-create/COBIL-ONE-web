import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const statusRaw = execSync('npx supabase status -o json', { encoding: 'utf8' });
// Remove any non-json lines before the json object
const jsonStart = statusRaw.indexOf('{');
const jsonEnd = statusRaw.lastIndexOf('}');
if (jsonStart === -1 || jsonEnd === -1) {
  throw new Error('Failed to parse supabase status output');
}
const status = JSON.parse(statusRaw.slice(jsonStart, jsonEnd + 1));

const envLines = [
  `# Generated for PGR12-SPIKEAUTH - local only`,
  `NEXT_PUBLIC_SUPABASE_URL=${status.API_URL}`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY=${status.ANON_KEY}`,
  `SUPABASE_SERVICE_ROLE_KEY=${status.SERVICE_ROLE_KEY}`,
  `SUPABASE_JWKS_URL=${status.API_URL}/auth/v1/.well-known/jwks.json`,
  `SUPABASE_JWT_ISSUER=${status.API_URL}/auth/v1`,
  `SUPABASE_JWT_AUD=authenticated`,
  `DATABASE_URL=${status.DB_URL}`,
  `PG_ADMIN_URL=${status.DB_URL}`,
  `PG_APP_URL=postgresql://cobil_app:cobil_app_secret@127.0.0.1:54322/postgres`,
];

const envPath = path.resolve(process.cwd(), '.env.spike.local');
fs.writeFileSync(envPath, envLines.join('\n') + '\n', 'utf8');
console.log('Successfully wrote .env.spike.local');
