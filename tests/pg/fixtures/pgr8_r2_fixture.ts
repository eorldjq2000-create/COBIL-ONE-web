import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, setupAuthEnv, createTestToken } from './pgr3_0_fixture';
import { initDefaultResources } from '../../../src/server/resources';

export interface R8R2Env {
  testDbName: string;
  seed: SeedData;
  tokenA: string;
  tokenB: string;
  ids: Record<string, string>;
}

const uid = () => crypto.randomUUID();

async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const msg = err instanceof Error ? err.message : '';
      if (!/tuple concurrently updated|concurrent|already exists/i.test(msg)) throw err;
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
    }
  }
  throw last;
}

async function dropDb(name: string) {
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
}

async function seedPrereqs(c: Client, s: SeedData): Promise<Record<string, string>> {
  const ids = {
    employee: uid(),
    cycle: uid(),
    posting: uid(),
    candidate: uid(),
    project: uid(),
    task: uid(),
  };
  const co = s.companyAId;
  const ins = (t: string, cols: string, vals: unknown[]) =>
    c.query(
      `INSERT INTO app.${t} (company_id, ${cols}) VALUES ($1, ${vals.map((_, i) => `$${i + 2}`).join(', ')})`,
      [co, ...vals]
    );

  await ins(
    'employee',
    'id, employee_no, name, hired_on, status, resident_id_ciphertext, resident_id_hmac, resident_id_masked',
    [ids.employee, 'EMP-R8', '인사테스터', '2026-01-02', 'ACTIVE', Buffer.from('c'), Buffer.from('h'), '900101-1******']
  );
  await ins('evaluation_cycle', 'id, name, starts_on, ends_on', [ids.cycle, '2026정기', '2026-01-01', '2026-12-31']);
  await ins(
    'job_posting',
    'id, posting_no, title, opened_on, privacy_notice_version',
    [ids.posting, 'POST-R8', '채용공고', '2026-01-01', 'v1']
  );
  await ins(
    'candidate',
    'id, name_ciphertext, email_hmac, contact_masked, consented_at',
    [ids.candidate, Buffer.from('지원자성명암호문'), Buffer.from('이메일해시'), '010-****-5678', '2026-01-01T00:00:00Z']
  );
  await ins('project', 'id, project_code, name, starts_on', [ids.project, 'PRJ-R8', '차세대ERP', '2026-01-01']);
  await ins('project_task', 'id, project_id, title', [ids.task, ids.project, 'WBS설계과제']);

  return ids;
}

export async function initR8R2Db(): Promise<R8R2Env> {
  await setupAuthEnv();
  initDefaultResources();

  return withRetry(async () => {
    const testDbName = `cobil_pgtest_r8r2_${crypto.randomBytes(4).toString('hex')}`;
    setPool({ database: testDbName });
    await dropDb(testDbName);
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    try {
      await migrate({ database: testDbName, pgConfig: adminConfig });
    } catch (err) {
      await dropDb(testDbName);
      throw err;
    }

    const c = new Client({ ...adminConfig, database: testDbName });
    await c.connect();
    const seed = await seedTestData(c);
    const ids = await seedPrereqs(c, seed);
    await c.end();

    const tokenA = await createTestToken(seed.userAId);
    const tokenB = await createTestToken(seed.userBId);

    return { testDbName, seed, tokenA, tokenB, ids };
  });
}

export async function cleanupR8R2Db(name?: string): Promise<void> {
  await closePool();
  if (name) await dropDb(name);
}
