import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { prepareCompat } from './compat-prep.mjs';

const { Client } = pg;

export async function migrate(options = {}) {
  const migrationsDir = options.migrationsDir || path.resolve(process.cwd(), 'db/migrations');
  const database = options.database || process.env.PGDATABASE || 'cobil_pgtest';
  
  let client;
  if (options.client) {
    client = options.client;
  } else {
    const pgConfig = {
      host: '127.0.0.1',
      port: 5432,
      user: 'postgres',
      ...(options.pgConfig || {}),
      database,
    };
    if (process.env.PG_ADMIN_URL && !options.pgConfig) {
      client = new Client({ connectionString: process.env.PG_ADMIN_URL, database });
    } else {
      client = new Client(pgConfig);
    }
  }

  const shouldClose = !options.client;
  let lockClient;
  let clusterLocked = false;

  try {
    if (options.skipClusterLock !== true) {
      // URL의 DB 이름이 postgres를 덮어쓰지 않도록 해석된 접속 정보를 사용한다.
      lockClient = new Client({
        ...options.pgConfig,
        ...client.connectionParameters,
        connectionString: undefined,
        password: client.password,
        database: 'postgres',
      });
      await lockClient.connect();
      await lockClient.query('SELECT pg_advisory_lock(7310224001)');
      clusterLocked = true;
    }
    if (shouldClose) {
      await client.connect();
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        checksum text NOT NULL
      );
    `);

    const existingRes = await client.query('SELECT version, checksum FROM public.schema_migrations');
    const existing = new Map();
    for (const row of existingRes.rows) {
      existing.set(row.version, row.checksum);
    }

    if (!fs.existsSync(migrationsDir)) {
      return { appliedCount: 0, applied: [] };
    }

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));

    const pending = files.filter((f) => !existing.has(f));
    if (pending.length > 0) await prepareCompat(client, { pending });
    const applied = [];

    for (const file of files) {
      const fullPath = path.join(migrationsDir, file);
      const content = fs.readFileSync(fullPath, 'utf8');
      const normalizedContent = content.replace(/\r\n/g, '\n');
      const normalizedChecksum = crypto.createHash('sha256').update(normalizedContent).digest('hex');
      const rawChecksum = crypto.createHash('sha256').update(content).digest('hex');
      const crlfChecksum = crypto.createHash('sha256').update(normalizedContent.replace(/\n/g, '\r\n')).digest('hex');

      if (existing.has(file)) {
        const recordedChecksum = existing.get(file);
        const matches =
          recordedChecksum === normalizedChecksum ||
          recordedChecksum === rawChecksum ||
          recordedChecksum === crlfChecksum;
        if (!matches) {
          throw new Error(
            `Migration checksum mismatch for ${file}: expected ${recordedChecksum}, got ${normalizedChecksum}`
          );
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(content);
        await client.query(
          'INSERT INTO public.schema_migrations (version, checksum) VALUES ($1, $2)',
          [file, normalizedChecksum]
        );
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        const wrapped = new Error(`Failed to apply migration ${file}: ${err.message}`, { cause: err });
        wrapped.code = err.code;
        wrapped.file = file;
        throw wrapped;
      }
    }

    if (process.env.COBIL_TEST_GRANT_ALL_MODULES === '1') {
      const regRes = await client.query(
        "SELECT to_regclass('app.company_feature_module') IS NOT NULL AND to_regclass('app.company') IS NOT NULL AS ok"
      );
      if (regRes.rows[0]?.ok) {
        await client.query(`
          create or replace function app.test_grant_all_modules() returns trigger language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$ begin insert into app.company_feature_module (company_id, module_id, enabled) select new.id, m, true from unnest(array['C','I','S','P','L','T','N','Q','F','H','A','G','U','B','D','Z','X','AD']) m on conflict (company_id, module_id) do nothing; return new; end $$;
          revoke all on function app.test_grant_all_modules() from public;
          drop trigger if exists test_grant_all_modules on app.company;
          create trigger test_grant_all_modules after insert on app.company for each row execute function app.test_grant_all_modules();
        `);
      }
    }

    return { appliedCount: applied.length, applied };
  } finally {
    try {
      if (shouldClose && client) {
        await client.end();
      }
    } finally {
      if (lockClient) {
        try {
          if (clusterLocked) {
            await lockClient.query('SELECT pg_advisory_unlock(7310224001)');
          }
        } finally {
          await lockClient.end();
        }
      }
    }
  }
}

export function isMainModule(argv1, metaUrl, windows = process.platform === 'win32') {
  if (!argv1) return false;
  const p = windows ? path.win32 : path.posix;
  const norm = (s) => (windows ? p.resolve(s).toLowerCase() : p.resolve(s));
  return norm(argv1) === norm(fileURLToPath(metaUrl, { windows }));
}

if (isMainModule(process.argv[1], import.meta.url)) {
  const targetDb = process.argv[2];
  migrate({ database: targetDb })
    .then((res) => {
      console.log(`Migrations complete. Applied ${res.appliedCount} migrations.`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
