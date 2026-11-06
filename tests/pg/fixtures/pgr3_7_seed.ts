import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, setupAuthEnv } from './pgr3_0_fixture';

export interface R7Env {
  testDbName: string;
  seed: SeedData;
  readOnlyAuthId: string;
  ids: Record<string, string>;
}

const uid = () => crypto.randomUUID();

// 다른 레인이 같은 클러스터를 쓰므로 롤·카탈로그 경합만 재시도한다(이 파일 안에서만 허용).
async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const msg = err instanceof Error ? err.message : '';
      if (!/tuple concurrently updated|concurrent|already exists/i.test(msg))
        throw err;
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

// 슈퍼유저로 넣는 부모·민감 열 시드(대표 문서 흐름과 민감 열 비노출 시험용)
async function seedHr(c: Client, s: SeedData): Promise<Record<string, string>> {
  const ids = {
    employee: uid(), policy: uid(), contract: uid(), candidate: uid(),
    resignation: uid(), severance: uid(), definition: uid(), instance: uid(),
    step: uid(), action: uid(), ledger: uid(), record: uid(), education: uid(),
  };
  const co = s.companyAId;
  const ins = (t: string, cols: string, vals: unknown[]) =>
    c.query(
      `INSERT INTO app.${t} (company_id, ${cols}) VALUES ($1, ${vals
        .map((_, i) => `$${i + 2}`)
        .join(', ')})`,
      [co, ...vals]
    );
  await ins('employee', 'id, employee_no, name, hired_on, status, resident_id_ciphertext, resident_id_hmac, resident_id_masked', [ids.employee, 'EMP-S1', '시드직원', '2026-01-02', 'ACTIVE', Buffer.from('cipher'), Buffer.from('hmac'), '900101-1******']);
  await ins('leave_policy', 'id, code, name, accrual_rule, valid_from', [ids.policy, 'ANNUAL', '연차', '{}', '2026-01-01']);
  await ins('employment_contract', 'id, employee_id, starts_on, contract_type, wage_terms_ciphertext', [ids.contract, ids.employee, '2026-01-02', 'FULL', Buffer.from('wage')]);
  await ins('candidate', 'id, name_ciphertext, email_hmac, contact_masked, consented_at', [ids.candidate, Buffer.from('name'), Buffer.from('mail'), '010-****-1234', '2026-01-01T00:00:00Z']);
  await ins('statutory_education', 'id, code, name, category', [ids.education, 'SAFE', '안전교육', 'SAFETY']);
  await ins('leave_ledger', 'id, employee_id, leave_policy_id, event_date, units, event_type, source_type, source_id, idempotency_key', [ids.ledger, ids.employee, ids.policy, '2026-01-02', '15', 'ACCRUAL', 'POLICY', ids.policy, `led-${ids.ledger}`]);
  await ins('education_record', 'id, education_id, employee_id', [ids.record, ids.education, ids.employee]);
  await ins('resignation', 'id, document_no, employee_id, requested_on, expected_last_day, status', [ids.resignation, `RS-SEED-${ids.resignation}`, ids.employee, '2026-02-01', '2026-02-28', 'APPROVED']);
  await ins('severance_pay', 'id, resignation_id, employee_id, service_days, average_wage_krw, severance_amount_krw, net_severance_krw', [ids.severance, ids.resignation, ids.employee, 30, 100000, 100000, 100000]);
  await ins('approval_definition', 'id, code, version_no, document_type', [ids.definition, 'LEAVE', 1, 'leave_request']);
  await ins('approval_instance', 'id, definition_id, document_type, document_id, requester_id, organization_snapshot, condition_snapshot, status', [ids.instance, ids.definition, 'leave_request', uid(), s.memberAId, '{}', '{}', 'APPROVED']);
  await ins('approval_step_instance', 'id, approval_instance_id, definition_step_id, assignee_id', [ids.step, ids.instance, uid(), s.memberAId]);
  await ins('approval_action', 'id, approval_instance_id, step_instance_id, actor_id, action, channel', [ids.action, ids.instance, ids.step, s.memberAId, 'APPROVE', 'WEB']);
  return ids;
}

export async function initR7Db(): Promise<R7Env> {
  await setupAuthEnv();
  return withRetry(async () => {
    const testDbName = `cobil_pgtest_r7_${crypto.randomBytes(4).toString('hex')}`;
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
    const ids = await seedHr(c, seed);
    // read 권한만 가진 멤버(쓰기 403 시험용)
    const readOnlyAuthId = uid();
    const roMember = uid();
    await c.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '읽기전용', 'ACTIVE')`,
      [roMember, seed.companyAId, readOnlyAuthId]
    );
    await c.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
      [uid(), seed.companyAId, roMember]
    );
    for (const rt of ['leave_request', 'approval_instance']) {
      await c.query(
        `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from) VALUES ($1, $2, $3, 'read', $4, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [uid(), seed.companyAId, roMember, rt]
      );
    }
    await c.end();
    return { testDbName, seed, readOnlyAuthId, ids };
  });
}

export async function cleanupR7Db(name?: string): Promise<void> {
  await closePool();
  if (name) await dropDb(name);
}

export async function countRows(env: R7Env, table: string): Promise<number> {
  const c = new Client({ ...adminConfig, database: env.testDbName });
  await c.connect();
  const r = await c.query(`SELECT count(*)::int AS n FROM app.${table}`);
  await c.end();
  return r.rows[0].n;
}
