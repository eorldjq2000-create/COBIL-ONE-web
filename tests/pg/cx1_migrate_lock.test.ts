import { describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';

const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
const clusterLockKey = '7310224001';

async function expectNoClusterLocks(admin: Client) {
  for (let i = 0; i < 20; i++) {
    const check = await admin.query(
      `SELECT pid FROM pg_locks
       WHERE locktype = 'advisory'
         AND classid = ($1::bigint >> 32)::oid
         AND objid = ($1::bigint & 4294967295)::oid AND objsubid = 1`,
      [clusterLockKey],
    );
    if (check.rows.length === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const result = await admin.query(
    `SELECT pid FROM pg_locks
     WHERE locktype = 'advisory'
       AND classid = ($1::bigint >> 32)::oid
       AND objid = ($1::bigint & 4294967295)::oid AND objsubid = 1`,
    [clusterLockKey],
  );
  expect(result.rows).toEqual([]);
}

async function withDatabases(
  count: number,
  run: (databases: string[], admin: Client) => Promise<void>,
) {
  const databases = Array.from(
    { length: count },
    () => `cobil_pgtest_miglock_${randomBytes(8).toString('hex')}`,
  );
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  try {
    for (const database of databases) await admin.query(`CREATE DATABASE ${database}`);
    await run(databases, admin);
  } finally {
    try {
      await expectNoClusterLocks(admin);
    } finally {
      try {
        for (const database of databases) {
          await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
        }
      } finally {
        await admin.end();
      }
    }
  }
}

describe('CX1-MIGLOCK: 클러스터 마이그레이션 잠금', () => {
  it('서로 다른 DB 6개의 동시 마이그레이션이 모두 성공하고 잠금을 해제한다', async () => {
    await withDatabases(6, async databases => {
      const migrations = databases.map(database => migrate({ database, pgConfig: adminConfig }));
      try {
        const results = await Promise.all(migrations);
        expect(results).toHaveLength(6);
        for (const result of results) {
          expect(result.appliedCount).toBeGreaterThan(0);
          expect(result.applied).toContain('0001_init.sql');
        }
      } finally {
        // 첫 실패 뒤에도 남은 마이그레이션이 끝난 다음 시험 DB를 삭제한다.
        await Promise.allSettled(migrations);
      }
    });
  });

  it.each([undefined, false, 'true'])('skipClusterLock=%s이면 잠금 실패 시 적용하지 않는다', async skipClusterLock => {
    await withDatabases(1, async ([database], admin) => {
      const target = new Client({ ...adminConfig, database });
      await target.connect();
      await admin.query('SELECT pg_advisory_lock($1)', [clusterLockKey]);
      try {
        await expect(migrate({
          database,
          pgConfig: {
            connectionString: `postgresql://postgres@127.0.0.1:5432/${database}`,
            lock_timeout: 100,
          },
          skipClusterLock,
        })).rejects.toThrow(/lock timeout/i);
        const result = await target.query("SELECT to_regclass('public.schema_migrations') AS table_name");
        expect(result.rows[0].table_name).toBeNull();
      } finally {
        try {
          await admin.query('SELECT pg_advisory_unlock($1)', [clusterLockKey]);
        } finally {
          await target.end();
        }
      }
    });
  });

  it('skipClusterLock=true이면 시험용 잠금 생략을 허용한다', async () => {
    await withDatabases(1, async ([database], admin) => {
      await admin.query('SELECT pg_advisory_lock($1)', [clusterLockKey]);
      try {
        const result = await migrate({
          database, pgConfig: { ...adminConfig, lock_timeout: 100 }, skipClusterLock: true,
        });
        expect(result.applied).toContain('0001_init.sql');
      } finally {
        await admin.query('SELECT pg_advisory_unlock($1)', [clusterLockKey]);
      }
    });
  });

  it('적용 실패 시 잠금을 해제하고 호출자가 준 연결을 유지한다', async () => {
    await withDatabases(1, async ([database]) => {
      await migrate({ database, pgConfig: adminConfig });
      const client = new Client({ ...adminConfig, database });
      await client.connect();
      try {
        await client.query("UPDATE public.schema_migrations SET checksum = 'corrupted' WHERE version = '0001_init.sql'");
        await expect(migrate({ client })).rejects.toThrow(/checksum mismatch/i);
        expect((await client.query('SELECT current_database() AS db')).rows[0].db).toBe(database);
      } finally {
        await client.end();
      }
    });
  });

  it('PG_ADMIN_URL 경로도 postgres DB의 잠금을 먼저 획득한다', async () => {
    await withDatabases(1, async ([database], admin) => {
      const previous = process.env.PG_ADMIN_URL;
      process.env.PG_ADMIN_URL = `postgresql://postgres@127.0.0.1:5432/${database}?lock_timeout=100`;
      await admin.query('SELECT pg_advisory_lock($1)', [clusterLockKey]);
      try {
        await expect(migrate({ database })).rejects.toThrow(/lock timeout/i);
      } finally {
        if (previous === undefined) delete process.env.PG_ADMIN_URL;
        else process.env.PG_ADMIN_URL = previous;
        await admin.query('SELECT pg_advisory_unlock($1)', [clusterLockKey]);
      }
    });
  });
});
