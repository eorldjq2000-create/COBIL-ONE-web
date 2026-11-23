import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { withDbClient } from './auditLog';
import type { DatabaseIdentity } from './types';

export const SANDBOX_PREFIX = 'cobil_restore_drill_';
export const isSandboxName = (name: string) => /^cobil_restore_drill_[a-f0-9]{32}$/.test(name);
export const quoteIdentifier = (name: string) => `"${name.replace(/"/g, '""')}"`;

// 백업·복구 연습 범위. Supabase 관리 스키마(auth·storage·realtime·vault·graphql·extensions)는
// 일반 Postgres 에 복원되지 않아(supabase_vault 확장·이벤트 트리거) 넣지 않는다. Auth 를 쓰기 시작하면 더한다.
export const BACKUP_SCHEMAS = ['app', 'public'] as const;
export const BACKUP_EXTENSIONS = ['pgcrypto'] as const;

export async function databaseIdentity(client: Client): Promise<DatabaseIdentity> {
  const { rows } = await client.query(`SELECT current_database() AS database,
    inet_server_addr()::text AS address, inet_server_port() AS port,
    system_identifier::text AS "systemIdentifier" FROM pg_control_system()`);
  const identity = rows[0] as DatabaseIdentity;
  if (!identity?.database || !identity.systemIdentifier) throw new Error('Database identity unavailable');
  return identity;
}

export function sameDatabase(a: DatabaseIdentity, b: DatabaseIdentity): boolean {
  // One cluster may accept connections through IPv4, IPv6 and multiple interfaces.
  return a.systemIdentifier === b.systemIdentifier && a.database === b.database;
}

export async function userTables(client: Client, schemas?: readonly string[]): Promise<Array<{ schema: string; table: string }>> {
  return (await client.query(`SELECT n.nspname AS schema, c.relname AS table
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND ($1::text[] IS NULL OR n.nspname = ANY($1::text[]))
      AND c.relkind IN ('r', 'p', 'f') ORDER BY n.nspname, c.relname`, [schemas ? [...schemas] : null])).rows;
}

export async function assertEmptyDatabase(client: Client): Promise<void> {
  if ((await userTables(client)).length) throw new Error('Restore target must be empty: user tables exist');
}

export async function tableRowCounts(client: Client): Promise<Record<string, number>> {
  const counts: Record<string, number> = Object.create(null);
  for (const { schema, table } of await userTables(client, BACKUP_SCHEMAS)) {
    const { rows } = await client.query(`SELECT count(*)::text AS count FROM ${quoteIdentifier(schema)}.${quoteIdentifier(table)}`);
    const count = Number(rows[0].count);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Table count exceeds supported precision');
    const simple = /^[a-z_][a-z\d_]*$/;
    const key = simple.test(schema) && simple.test(table) ? `${schema}.${table}` :
      `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
    counts[key] = count;
  }
  return counts;
}

export async function createSandbox(adminUrl: string, source: DatabaseIdentity) {
  return withDbClient(adminUrl, async (client) => {
    if (sameDatabase(await databaseIdentity(client), source)) throw new Error('Restore target is the same source database');
    await assertEmptyDatabase(client);
    const name = `${SANDBOX_PREFIX}${randomUUID().replace(/-/g, '')}`;
    await client.query(`CREATE DATABASE ${quoteIdentifier(name)} TEMPLATE template0`);
    const url = new URL(adminUrl);
    url.pathname = `/${name}`;
    // 덤프가 CREATE SCHEMA public 을 담고 있어서, 갓 만든 샌드박스의 빈 public 을 먼저 지운다.
    try {
      await withDbClient(url.toString(), (sandbox) => sandbox.query('DROP SCHEMA public'));
    } catch (error) {
      await client.query(`DROP DATABASE ${quoteIdentifier(name)} WITH (FORCE)`);
      throw error;
    }
    return { name, url: url.toString(), adminUrl };
  });
}

export async function dropSandbox(sandbox: { name: string; adminUrl: string }): Promise<void> {
  if (!isSandboxName(sandbox.name)) throw new Error('Refusing to drop a non-sandbox database');
  await withDbClient(sandbox.adminUrl, async (client) => {
    await client.query(`DROP DATABASE ${quoteIdentifier(sandbox.name)} WITH (FORCE)`);
  });
}
