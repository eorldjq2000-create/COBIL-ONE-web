import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { applyMigrations } from '../../../ops/local-installer/launcher.mjs';
import { startFakeLicenseServer } from './crawlLib.mjs';

const stamp = new Date().toISOString().replace(/:/g, '-');
const OUT = process.env.CRAWL_OUT_DIR || path.join(os.tmpdir(), 'cobil-crawl', stamp);
const PG_BIN = process.env.CRAWL_PG_BIN || '/usr/lib/postgresql/17/bin';
const PG_PORT = process.env.CRAWL_PG_PORT || '55432';
const APP_PORT = process.env.CRAWL_APP_PORT || '3210';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

fs.mkdirSync(OUT, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-crawl-pg-'));
const dataDir = path.join(tmp, 'data');

let serverProc, fakeSrv, adminClient, pgStarted = false, exitCode = 1;
const runOrThrow = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 실패(${r.status}): ${r.stderr || r.stdout}`);
};

try {
  runOrThrow(path.join(PG_BIN, 'initdb'), ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C.UTF-8']);
  runOrThrow(path.join(PG_BIN, 'pg_ctl'), ['-D', dataDir, '-l', path.join(tmp, 'pg.log'), '-w', '-o', `-p ${PG_PORT} -c listen_addresses=127.0.0.1 -k ${tmp}`, 'start']);
  pgStarted = true;

  const pgBase = `postgres://postgres@127.0.0.1:${PG_PORT}`;
  const initClient = new pg.Client({ connectionString: `${pgBase}/postgres` });
  await initClient.connect();
  await initClient.query("CREATE DATABASE cobil_one ENCODING 'UTF8'");
  await initClient.end();

  const dbUrl = `${pgBase}/cobil_one`;
  await applyMigrations({ databaseUrl: dbUrl, migrationsDir: path.resolve('db/migrations') });

  const appPass = crypto.randomBytes(24).toString('hex');
  adminClient = new pg.Client({ connectionString: dbUrl });
  await adminClient.connect();
  await adminClient.query(`ALTER ROLE cobil_app WITH LOGIN PASSWORD ${adminClient.escapeLiteral(appPass)}`);
  const trig = await adminClient.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'test_grant_all_modules'");
  const localTrig = await adminClient.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'local_seed_all_modules'");
  const seed = { grantAllTrigger: trig.rows[0].n, localSeedTrigger: localTrig.rows[0].n, companyId: null, modules: [] };

  fakeSrv = await startFakeLicenseServer({ logFile: path.join(OUT, 'license-calls.jsonl') });

  if (process.env.CRAWL_SKIP_BUILD === '1') {
    if (!fs.existsSync('.next/standalone/server.js')) throw new Error('.next/standalone/server.js 없음');
  } else {
    const b = spawnSync(npm, ['run', 'build'], { stdio: 'inherit', env: { ...process.env, COBIL_LOCAL_BUILD: 'true', NEXT_PUBLIC_COBIL_LOCAL_MODE: 'true', NODE_OPTIONS: '--max-old-space-size=3584' } });
    if (b.status !== 0) throw new Error(`빌드 실패(${b.status})`);
    fs.cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
    fs.cpSync('public', '.next/standalone/public', { recursive: true });
  }

  const env = { ...process.env };
  for (const k of ['COBIL_TEST_GRANT_ALL_MODULES', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) delete env[k];
  const appDbUrl = `postgres://cobil_app:${encodeURIComponent(appPass)}@127.0.0.1:${PG_PORT}/cobil_one`;
  Object.assign(env, {
    PORT: APP_PORT, HOSTNAME: '127.0.0.1',
    COBIL_LOCAL_MODE: 'true', NEXT_PUBLIC_COBIL_LOCAL_MODE: 'true', COBIL_LOCAL_BUILD: 'true',
    DATABASE_URL: appDbUrl, PG_APP_URL: appDbUrl,
    LOCAL_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    VAT_ENCRYPTION_SECRET: crypto.randomBytes(32).toString('hex'),
    CARRIER_ENCRYPTION_SECRET: crypto.randomBytes(32).toString('hex'),
    LICENSE_SERVER_URL: fakeSrv.url, COBIL_BASE_DIR: tmp,
    CRAWL_EGRESS_LOG: path.join(OUT, 'server-egress.jsonl'),
    NODE_OPTIONS: `--import ${pathToFileURL(path.resolve('tests/e2e/crawl/egressLog.mjs')).href}`,
  });

  const baseUrl = `http://127.0.0.1:${APP_PORT}`;
  const portBusy = await fetch(`${baseUrl}/`).then(() => true, () => false);
  if (portBusy) throw new Error(`포트 ${APP_PORT} 를 이미 다른 프로세스가 쓴다`);

  const logFd = fs.openSync(path.join(OUT, 'server.log'), 'a');
  serverProc = spawn(process.execPath, ['.next/standalone/server.js'], { env, stdio: ['ignore', logFd, logFd] });
  fs.closeSync(logFd);

  for (let i = 0; i < 180; i++) {
    if (serverProc.exitCode !== null) throw new Error(`서버가 기동 중 종료됨(${serverProc.exitCode})`);
    try {
      const r = await fetch(`${baseUrl}/ko/login`);
      if (r.status < 500) break;
    } catch { /* wait */ }
    if (i === 179) throw new Error('서버 기동 시간 초과');
    await new Promise((r) => setTimeout(r, 1000));
  }

  const email = 'crawl-owner@cobil.test';
  const password = crypto.randomBytes(12).toString('hex') + 'Aa1!';
  const sRes = await fetch(`${baseUrl}/api/v2/local-auth`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'signup', email, password, display_name: '크롤 관리자' }),
  });
  const sText = await sRes.text();
  if (sRes.status !== 200) throw new Error(`회원가입 실패(${sRes.status}): ${sText.slice(0, 300)}`);
  const token = JSON.parse(sText).session.access_token;

  const cRes = await fetch(`${baseUrl}/api/v2/onboarding/company`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
    body: JSON.stringify({ company_name: '크롤시험 주식회사', display_name: '크롤 관리자', agree_terms: true, agree_privacy: true, agree_dpa: true, agree_marketing: false, license_code: 'CRWL-0000-0000-0001' }),
  });
  const cText = await cRes.text();
  if (cRes.status !== 201) throw new Error(`회사 등록 실패(${cRes.status}): ${cText.slice(0, 300)}`);
  seed.companyId = JSON.parse(cText).company_id;
  seed.modules = (await adminClient.query('SELECT * FROM app.company_feature_module WHERE company_id = $1 ORDER BY module_id', [seed.companyId])).rows;
  const fRes = await fetch(`${baseUrl}/api/v2/me/flags`, { headers: { authorization: `Bearer ${token}`, 'x-company-id': seed.companyId } });
  seed.flagsStatus = fRes.status;
  seed.flagModules = fRes.ok ? (await fRes.json()).modules : null;
  const seedJsonPath = path.join(OUT, 'seed.json');
  fs.writeFileSync(seedJsonPath, JSON.stringify(seed, null, 2));

  exitCode = await new Promise((resolve) => {
    const child = spawn(npx, ['playwright', 'test', '--config', 'playwright.crawl.config.ts'], {
      stdio: 'inherit',
      env: {
        ...process.env, E2E_BASE_URL: baseUrl, CRAWL_EMAIL: email, CRAWL_PASSWORD: password,
        CRAWL_OUT_DIR: OUT, CRAWL_SEED_JSON: seedJsonPath,
        CRAWL_EGRESS_LOG: path.join(OUT, 'server-egress.jsonl'),
        CRAWL_LICENSE_LOG: path.join(OUT, 'license-calls.jsonl'),
        LICENSE_SERVER_URL: fakeSrv.url,
      },
    });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  const srvLog = path.join(OUT, 'server.log');
  if (fs.existsSync(srvLog)) {
    const lines = fs.readFileSync(srvLog, 'utf8').split('\n');
    console.error(lines.slice(-40).join('\n'));
  }
  process.exitCode = 1;
} finally {
  if (serverProc) serverProc.kill('SIGTERM');
  if (fakeSrv) await fakeSrv.close().catch(() => {});
  if (adminClient) await adminClient.end().catch(() => {});
  if (pgStarted) spawnSync(path.join(PG_BIN, 'pg_ctl'), ['-D', dataDir, '-m', 'fast', 'stop']);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`CRAWL_OUT_DIR=${OUT}`);
  const rep = path.join(OUT, 'crawl-report.md');
  if (fs.existsSync(rep)) console.log(fs.readFileSync(rep, 'utf8'));
  if (!process.exitCode) process.exit(exitCode ?? 1);
}
