import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  isPrivateLanIpv4,
  selectPrimaryLanIp,
  ensureLocalEnvFile,
  loadEnvIntoProcess,
} from './envBootstrap.mjs';
import {
  applyMigrationsWithPsql,
  checkTcp,
  ensurePortablePostgres,
  LOCAL_MODULE_SEED_SQL,
  stopPortablePostgres,
} from './pgRuntime.mjs';

export { isPrivateLanIpv4, selectPrimaryLanIp, ensureLocalEnvFile, loadEnvIntoProcess };
export const checkPostgresTcp = checkTcp;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function applyMigrations({ databaseUrl, migrationsDir }) {
  if (!fs.existsSync(migrationsDir)) throw new Error(`Migrations directory not found: ${migrationsDir}`);
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  if (files.length === 0) return { applied: [], skipped: [] };

  const pgMod = await import('pg');
  const Client = pgMod.Client || pgMod.default?.Client;
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const applied = [];
  const skipped = [];
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS public.local_schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());`);
    const existing = await client.query('SELECT filename FROM public.local_schema_migrations');
    const doneSet = new Set(existing.rows.map((r) => r.filename));
    for (const file of files) {
      if (doneSet.has(file)) { skipped.push(file); continue; }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO public.local_schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration failed at ${file}: ${err.message}`);
      }
    }
    await client.query(LOCAL_MODULE_SEED_SQL);
  } finally {
    await client.end();
  }
  return { applied, skipped };
}

function parseArgs(argv) {
  const flags = new Set();
  const opts = {};
  for (const arg of argv) {
    if (arg.startsWith('--') && arg.includes('=')) {
      const idx = arg.indexOf('=');
      opts[arg.slice(2, idx)] = arg.slice(idx + 1);
    } else if (arg.startsWith('--')) flags.add(arg.slice(2));
  }
  return { flags, opts };
}

function openBrowserUrl(url) {
  if (process.platform !== 'win32') return;
  const child = spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
}

async function waitForHttpReady(port, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await checkTcp({ host: '127.0.0.1', port, timeoutMs: 400 })).ok) return true;
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

async function main() {
  const { flags, opts } = parseArgs(process.argv.slice(2));
  const baseDir = path.resolve(opts['base-dir'] || path.join(__dirname, '..', '..'));
  const appDir = path.resolve(opts['app-dir'] || path.join(baseDir, '.next', 'standalone'));
  const templatePath = path.resolve(opts.template || path.join(__dirname, 'local-env.template'));
  const envFilePath = path.resolve(opts['env-target'] || opts['env-file'] || path.join(baseDir, '.env.local'));
  const migrationsDir = path.resolve(opts.migrations || path.join(baseDir, 'db', 'migrations'));

  const envRes = ensureLocalEnvFile(templatePath, envFilePath);
  loadEnvIntoProcess(envFilePath);

  const port = Number(process.env.PORT || 3000);
  const localUrl = `http://127.0.0.1:${port}`;
  console.log('[COBIL-ONE] 환경 설정 준비 완료');
  console.log(`[COBIL-ONE] Local URL : ${localUrl}`);
  console.log(`[COBIL-ONE] Office LAN: http://${selectPrimaryLanIp()}:${port}`);
  if (flags.has('init-only')) return;

  const pgHost = process.env.COBIL_PG_HOST || '127.0.0.1';
  const pgPort = Number(process.env.COBIL_PG_PORT || 54329);
  const dbName = process.env.COBIL_PG_DB || 'cobil_one';
  const appUser = process.env.COBIL_PG_USER || 'cobil_app';
  const adminPass = process.env.COBIL_PG_ADMIN_PASSWORD || '';
  const appPass = process.env.DATABASE_URL ? decodeURIComponent(new URL(process.env.DATABASE_URL).password || '') : '';

  const pgInfo = await ensurePortablePostgres({ baseDir, host: pgHost, port: pgPort, dbName, adminPass });
  if (!pgInfo.tcp.ok) {
    console.error(`[COBIL-ONE] PostgreSQL unreachable at ${pgHost}:${pgPort} (${pgInfo.tcp.reason}).`);
    process.exitCode = 1;
    return;
  }
  console.log(`[COBIL-ONE] PostgreSQL reachable at ${pgHost}:${pgPort}`);
  if (flags.has('check-db')) return;

  if (flags.has('migrate')) {
    console.log('[COBIL-ONE] 데이터베이스 초기화 중...');
    const migRes = pgInfo.pgBinDir && adminPass
      ? await applyMigrationsWithPsql({ psqlPath: path.join(pgInfo.pgBinDir, 'psql.exe'), host: pgHost, port: pgPort, adminPass, dbName, migrationsDir, appUser, appPass })
      : await applyMigrations({ databaseUrl: process.env.DATABASE_URL, migrationsDir });
    console.log(`[COBIL-ONE] Migrations applied: ${migRes.applied.length}, skipped: ${migRes.skipped.length}`);
    if (flags.has('migrate-only')) return;
  }

  const serverEntry = path.join(appDir, 'server.js');
  if (!fs.existsSync(serverEntry)) {
    console.error(`[COBIL-ONE] Standalone server.js not found: ${serverEntry}`);
    process.exitCode = 1;
    return;
  }

  console.log(`[COBIL-ONE] Starting COBIL-ONE server...`);
  const { COBIL_PG_ADMIN_PASSWORD: _omitAdminPass, ...baseEnv } = process.env;
  const pgBinEnv = pgInfo.pgBinDir ? { PG_DUMP_PATH: path.join(pgInfo.pgBinDir, 'pg_dump.exe'), PG_RESTORE_PATH: path.join(pgInfo.pgBinDir, 'pg_restore.exe') } : {};
  const child = spawn(process.execPath, [serverEntry], {
    cwd: appDir,
    env: { ...baseEnv, TZ: 'Asia/Seoul', ...pgBinEnv, HOSTNAME: baseEnv.HOSTNAME || '0.0.0.0', PORT: String(port), COBIL_BASE_DIR: baseDir, PG_APP_URL: baseEnv.PG_APP_URL || baseEnv.DATABASE_URL || '' },
    stdio: 'inherit',
  });
  const cleanup = () => {
    try { child.kill('SIGTERM'); } catch {}
    if (pgInfo.startedByLauncher) stopPortablePostgres(pgInfo);
  };
  process.on('SIGINT', () => { cleanup(); process.exit(0); });
  process.on('SIGTERM', () => { cleanup(); process.exit(0); });
  child.on('exit', (code) => {
    if (pgInfo.startedByLauncher) stopPortablePostgres(pgInfo);
    process.exit(code ?? 0);
  });

  if (await waitForHttpReady(port)) {
    console.log(`[COBIL-ONE] Ready! Open in browser: ${localUrl}`);
    if (!flags.has('no-browser')) openBrowserUrl(localUrl);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('[COBIL-ONE] Launcher error:', err.message);
    process.exit(1);
  });
}
