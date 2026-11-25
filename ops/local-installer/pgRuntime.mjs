import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 로컬 설치본 전용: 첫 회사 생성 때 18개 모듈 ON 행 시드(사장님 결정 O7). SaaS 마이그레이션(db/migrations·scripts/db/migrate.mjs)에는 넣지 않는다.
export const LOCAL_MODULE_SEED_SQL = `
create or replace function app.local_seed_all_modules() returns trigger language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
begin
  insert into app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at)
  select new.id, m, true, 'ON', clock_timestamp()
  from unnest(array['C','I','S','P','L','T','N','Q','F','H','A','G','U','B','D','Z','X','AD']) m
  on conflict (company_id, module_id) do nothing;
  return new;
end $$;
revoke all on function app.local_seed_all_modules() from public;
drop trigger if exists local_seed_all_modules on app.company;
create trigger local_seed_all_modules after insert on app.company for each row execute function app.local_seed_all_modules();
insert into app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at)
select c.id, m, true, 'ON', clock_timestamp()
from app.company c
cross join unnest(array['C','I','S','P','L','T','N','Q','F','H','A','G','U','B','D','Z','X','AD']) m
on conflict (company_id, module_id) do nothing;
`;

export function checkTcp({ host = '127.0.0.1', port = 5432, timeoutMs = 2500 } = {}) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const done = (ok, reason) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, host, port, reason });
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true, 'connected'));
    socket.once('timeout', () => done(false, 'timeout'));
    socket.once('error', (err) => done(false, err.code || 'error'));
  });
}

export function resolvePgBinDir(baseDir) {
  const binDir = path.join(baseDir, 'runtime', 'pgsql', 'bin');
  const req = ['pg_ctl.exe', 'initdb.exe', 'psql.exe'].map((f) => path.join(binDir, f));
  return req.every((p) => fs.existsSync(p)) ? binDir : null;
}

function readLogTail(logFile, lines = 25) {
  if (!fs.existsSync(logFile)) return '';
  return fs.readFileSync(logFile, 'utf8').split(/\r?\n/).slice(-lines).join('\n').trim();
}

export function runPsql({ psqlPath, host, port, user, password, dbName, sql, filePath }) {
  const args = ['-h', host, '-p', String(port), '-U', user, '-d', dbName, '-v', 'ON_ERROR_STOP=1', '-X', '-q'];
  if (filePath) args.push('-1', '-f', filePath);
  else args.push('-tA', '-c', sql);
  const res = spawnSync(psqlPath, args, {
    env: { ...process.env, PGPASSWORD: password, PGCLIENTENCODING: 'UTF8' },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(`psql failed (${filePath || sql}): ${(res.stderr || res.stdout || '').trim()}`);
  }
  return (res.stdout || '').trim();
}

function assertIdent(val, label) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(val)) throw new Error(`Invalid ${label}: ${val}`);
  return val;
}

export async function ensurePortablePostgres({ baseDir, host, port, dbName, adminPass }) {
  const pgBinDir = resolvePgBinDir(baseDir);
  const pgDataDir = path.join(baseDir, 'data', 'pgdata');
  const logDir = path.join(baseDir, 'logs');
  const logFile = path.join(logDir, 'postgres.log');
  let startedByLauncher = false;

  const initial = await checkTcp({ host, port, timeoutMs: 1200 });
  if (!initial.ok) {
    if (!pgBinDir) return { pgBinDir: null, pgDataDir, startedByLauncher: false, tcp: initial };
    if (!adminPass) throw new Error('COBIL_PG_ADMIN_PASSWORD is missing in .env.local');
    fs.mkdirSync(pgDataDir, { recursive: true });
    fs.mkdirSync(logDir, { recursive: true });

    if (!fs.existsSync(path.join(pgDataDir, 'PG_VERSION'))) {
      console.log('[COBIL-ONE] Initializing embedded PostgreSQL 16 cluster...');
      const pwFile = path.join(logDir, `.pgpw-${process.pid}.tmp`);
      fs.writeFileSync(pwFile, `${adminPass}\n`, 'utf8');
      try {
        const initRes = spawnSync(
          path.join(pgBinDir, 'initdb.exe'),
          ['-D', pgDataDir, '-U', 'postgres', '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C', `--pwfile=${pwFile}`],
          { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', windowsHide: true },
        );
        if (initRes.status !== 0) {
          throw new Error(`initdb failed: ${(initRes.stderr || initRes.stdout || '').trim()}`);
        }
      } finally {
        try { fs.unlinkSync(pwFile); } catch { }
      }
      fs.appendFileSync(path.join(pgDataDir, 'postgresql.conf'), `\nlisten_addresses = '127.0.0.1'\nport = ${port}\n`, 'utf8');
    }

    const pgConf = path.join(pgDataDir, 'postgresql.conf');
    if (fs.existsSync(pgConf) && !fs.readFileSync(pgConf, 'utf8').includes('# cobil-50user-tuned')) {
      fs.appendFileSync(pgConf, `\n# cobil-50user-tuned\nmax_connections = 100\nshared_buffers = 256MB\neffective_cache_size = 1GB\nwork_mem = 8MB\n`, 'utf8');
    }

    console.log(`[COBIL-ONE] Starting embedded PostgreSQL on ${host}:${port}...`);
    const startRes = spawnSync(
      path.join(pgBinDir, 'pg_ctl.exe'),
      ['-D', pgDataDir, '-l', logFile, '-o', `-p ${port} -h 127.0.0.1`, '-w', 'start'],
      { stdio: 'ignore', windowsHide: true },
    );
    if (startRes.status !== 0) {
      throw new Error(`pg_ctl start failed (exit=${startRes.status})\n${readLogTail(logFile)}`);
    }
    startedByLauncher = true;
    for (let i = 0; i < 30; i += 1) {
      if ((await checkTcp({ host, port, timeoutMs: 500 })).ok) break;
      await sleep(500);
    }
  }

  const finalTcp = await checkTcp({ host, port, timeoutMs: 2000 });
  if (!finalTcp.ok) return { pgBinDir, pgDataDir, startedByLauncher, tcp: finalTcp };

  if (pgBinDir && adminPass) {
    const safeDb = assertIdent(dbName, 'database name');
    const psqlPath = path.join(pgBinDir, 'psql.exe');
    const exists = runPsql({ psqlPath, host, port, user: 'postgres', password: adminPass, dbName: 'postgres', sql: `SELECT 1 FROM pg_database WHERE datname = '${safeDb}';` });
    if (exists !== '1') {
      runPsql({ psqlPath, host, port, user: 'postgres', password: adminPass, dbName: 'postgres', sql: `CREATE DATABASE "${safeDb}" ENCODING 'UTF8';` });
    }
  }
  return { pgBinDir, pgDataDir, startedByLauncher, tcp: finalTcp };
}

export async function applyMigrationsWithPsql({ psqlPath, host, port, adminPass, dbName, migrationsDir, appUser, appPass }) {
  if (!fs.existsSync(migrationsDir)) throw new Error(`Migrations directory not found: ${migrationsDir}`);
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  runPsql({
    psqlPath, host, port, user: 'postgres', password: adminPass, dbName,
    sql: 'CREATE TABLE IF NOT EXISTS public.local_schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());',
  });
  const doneRaw = runPsql({ psqlPath, host, port, user: 'postgres', password: adminPass, dbName, sql: 'SELECT filename FROM public.local_schema_migrations;' });
  const doneSet = new Set(doneRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));

  const applied = [];
  const skipped = [];
  for (const file of files) {
    if (doneSet.has(file)) { skipped.push(file); continue; }
    runPsql({ psqlPath, host, port, user: 'postgres', password: adminPass, dbName, filePath: path.join(migrationsDir, file) });
    const safeFile = file.replace(/'/g, "''");
    runPsql({ psqlPath, host, port, user: 'postgres', password: adminPass, dbName, sql: `INSERT INTO public.local_schema_migrations (filename) VALUES ('${safeFile}') ON CONFLICT DO NOTHING;` });
    applied.push(file);
  }
  runPsql({ psqlPath, host, port, user: 'postgres', password: adminPass, dbName, sql: LOCAL_MODULE_SEED_SQL });
  if (appUser && appPass) {
    const safeUser = assertIdent(appUser, 'app user');
    const safePass = appPass.replace(/'/g, "''");
    runPsql({
      psqlPath, host, port, user: 'postgres', password: adminPass, dbName,
      sql: `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${safeUser}') THEN CREATE ROLE "${safeUser}" WITH LOGIN PASSWORD '${safePass}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; ELSE ALTER ROLE "${safeUser}" WITH LOGIN PASSWORD '${safePass}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$;`,
    });
  }
  return { applied, skipped };
}

export function stopPortablePostgres({ pgBinDir, pgDataDir }) {
  if (!pgBinDir || !fs.existsSync(path.join(pgDataDir, 'postmaster.pid'))) return;
  spawnSync(path.join(pgBinDir, 'pg_ctl.exe'), ['-D', pgDataDir, '-m', 'fast', 'stop'], { stdio: 'ignore', windowsHide: true });
}
