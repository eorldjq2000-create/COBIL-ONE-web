import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';

describe('PGR12-PERF1: 외래키(FK) 인덱스 검증 (tests/pg/fk_index.test.ts)', () => {
  const testDbName = `cobil_pgtest_fkind_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let client: Client;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    // 0001_init.sql 부터 0032_perf_indexes.sql 까지 전체 마이그레이션 적용
    await migrate({
      database: testDbName,
      pgConfig: adminConfig,
    });

    client = new Client({ ...adminConfig, database: testDbName });
    await client.connect();
  });

  afterAll(async () => {
    if (client) {
      await client.end();
    }
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('전체 마이그레이션 적용 새 DB에서 app 스키마 외래키 중 선두 열이 인덱스로 덮이지 않은 것이 0개여야 함', async () => {
    // Supabase Postgres Best Practices 및 pg_constraint 기준 외래키 컬럼 접두사(prefix) 인덱스 누락 감지 쿼리
    const query = `
      SELECT
        c.conname,
        c.conrelid::regclass::text as table_name,
        string_agg(a.attname, ', ' order by u.attposition) as fk_columns
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS u(attnum, attposition) ON true
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
      WHERE c.contype = 'f'
        AND n.nspname = 'app'
        AND NOT EXISTS (
          SELECT 1
          FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey
        )
      GROUP BY c.conname, c.conrelid
      ORDER BY table_name, c.conname;
    `;

    const result = await client.query(query);

    // 0032_perf_indexes.sql 마이그레이션 적용 전에는 정확히 32개의 외래키 인덱스가 누락되어 실패했음.
    // 마이그레이션 적용 후에는 누락 건수가 0개여야 한다.
    expect(result.rows).toHaveLength(0);
  });
});
