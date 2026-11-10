import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, Pool } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedPlatformOperators } from './fixtures/pgr2a_seed';

describe('W4 atomic TOTP attempts and approved sessions in real PG', () => {
  const database = `cobil_pgtest_w4_totp_${randomBytes(4).toString('hex')}`;
  const config = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let admin: Client;
  let pool: Pool;
  let created = false;
  const step = 12345678n;
  async function operator() { return (await seedPlatformOperators(admin)).operatorActiveId; }
  async function begin(id: string, at = step) {
    return (await pool.query('SELECT app.verify_totp_rate_limit($1, $2) AS status', [id, at.toString()])).rows[0].status;
  }
  async function result(id: string, success: boolean, at = step) {
    return (success
      ? await pool.query('SELECT app.complete_operator_mfa($1, $2, $3, $4) AS status', [id, at.toString(), randomUUID(), 'ADMIN_MFA_VERIFY'])
      : await pool.query('SELECT app.operator_totp_status($1, $2) AS status', [id, at.toString()])).rows[0].status;
  }
  async function complete(id: string, sessionId: string, action = 'ADMIN_MFA_VERIFY') {
    return (await pool.query('SELECT app.complete_operator_mfa($1, $2, $3, $4) AS status', [id, step.toString(), sessionId, action])).rows[0].status;
  }
  beforeAll(async () => {
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try { await cluster.query(`CREATE DATABASE ${database}`); created = true; } finally { await cluster.end(); }
    await migrate({ database, pgConfig: config });
    admin = new Client({ ...config, database }); await admin.connect();
    await admin.query('ALTER ROLE cobil_admin LOGIN');
    pool = new Pool({ ...config, database, user: 'cobil_admin', max: 20 });
  });
  afterAll(async () => {
    await pool?.end();
    await admin?.end();
    if (!created) return;
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try { await cluster.query(`DROP DATABASE ${database} WITH (FORCE)`); } finally { await cluster.end(); }
  });
  it('preserves lockout and extends reuse protection across the accepted drift window', async () => {
    const id = await operator();
    expect(await begin(id)).toBe('OK');
    expect(await result(id, true)).toBe('OK');
    for (const offset of [0n, 1n, 2n]) expect(await begin(id, step + offset)).toBe('STEP_REUSED');
    const next = step + 3n;
    for (let i = 0; i < 9; i++) {
      expect(await begin(id, next)).toBe('OK');
      expect(await result(id, false, next)).toBe('FAILED');
    }
    expect(await begin(id, next)).toBe('LOCKED');
    expect(await result(id, false, next)).toBe('LOCKED');
    expect(await begin(id, next + 1n)).toBe('LOCKED');
    expect(await result(id, true, next)).toBe('LOCKED');
  });
  it('20 concurrent failures cannot lose increments or bypass the lock', async () => {
    const id = await operator();
    const statuses = await Promise.all(Array.from({ length: 20 }, async () => {
      const status = await begin(id);
      return status === 'OK' ? result(id, false) : status;
    }));
    expect(statuses.filter(s => s === 'LOCKED').length).toBeGreaterThanOrEqual(11);
    expect(statuses.every(s => s === 'FAILED' || s === 'LOCKED')).toBe(true);
    const row = await admin.query('SELECT failed_attempts, locked_until > clock_timestamp() AS locked FROM app.operator_totp_rate_limit WHERE operator_id = $1', [id]);
    expect(row.rows).toEqual([{ failed_attempts: 10, locked: true }]);
    expect(await begin(id)).toBe('LOCKED');
  });
  it('only one simultaneous success consumes a step, resets failures and approves a session', async () => {
    const id = await operator();
    const sessions = [randomUUID(), randomUUID()];
    expect(await Promise.all([begin(id), begin(id)])).toEqual(['OK', 'OK']);
    const statuses = await Promise.all(sessions.map(s => complete(id, s)));
    expect(statuses.slice().sort()).toEqual(['OK', 'STEP_REUSED']);
    const approved = await admin.query('SELECT session_id FROM app.operator_mfa_session WHERE operator_id = $1', [id]);
    expect(approved.rows).toEqual([{ session_id: sessions[statuses.indexOf('OK')] }]);
    const state = await admin.query('SELECT failed_attempts, last_used_step FROM app.operator_totp_rate_limit WHERE operator_id = $1', [id]);
    expect(state.rows).toEqual([{ failed_attempts: 0, last_used_step: step.toString() }]);
    const audit = await admin.query('SELECT action, succeeded FROM app.operator_audit WHERE operator_id = $1', [id]);
    expect(audit.rows).toEqual([{ action: 'ADMIN_MFA_VERIFY', succeeded: true }]);
    const time = await pool.query('SELECT app.operator_mfa_session_time($1, $2) AS verified_at', [id, approved.rows[0].session_id]);
    expect(time.rows[0].verified_at).toBeGreaterThan(0);
    expect((await pool.query('SELECT app.operator_mfa_session_time($1, $2) AS verified_at', [id, randomUUID()])).rows).toEqual([{ verified_at: null }]);
  });
  it('rolls back the step, failure reset and session approval when audit insertion fails', async () => {
    const id = await operator();
    expect(await begin(id)).toBe('OK');
    await admin.query(`CREATE FUNCTION app.reject_mfa_test_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'TEST_AUDIT_REJECTED'; END; $$`);
    await admin.query('CREATE TRIGGER reject_mfa_test_audit BEFORE INSERT ON app.operator_audit FOR EACH ROW EXECUTE FUNCTION app.reject_mfa_test_audit()');
    try { await expect(complete(id, randomUUID())).rejects.toThrow(/AUDIT_UNAVAILABLE/); }
    finally { await admin.query('DROP TRIGGER reject_mfa_test_audit ON app.operator_audit'); }
    const state = await admin.query('SELECT failed_attempts, last_used_step FROM app.operator_totp_rate_limit WHERE operator_id = $1', [id]);
    expect(state.rows).toEqual([{ failed_attempts: 1, last_used_step: null }]);
    expect((await admin.query('SELECT count(*)::int AS n FROM app.operator_mfa_session WHERE operator_id = $1', [id])).rows).toEqual([{ n: 0 }]);
    expect((await admin.query('SELECT count(*)::int AS n FROM app.operator_audit WHERE operator_id = $1', [id])).rows).toEqual([{ n: 0 }]);
  });
  it('denies suspended operators and direct table access with zero approvals', async () => {
    const operators = await seedPlatformOperators(admin);
    expect(await begin(operators.operatorSuspendedId)).toBe('INVALID');
    expect(await result(operators.operatorSuspendedId, true)).toBe('INVALID');
    expect(await complete(operators.operatorSuspendedId, randomUUID())).toBe('INVALID');
    expect((await admin.query('SELECT count(*)::int AS n FROM app.operator_totp_rate_limit WHERE operator_id = $1', [operators.operatorSuspendedId])).rows).toEqual([{ n: 0 }]);
    await expect(pool.query('SELECT * FROM app.operator_mfa_session')).rejects.toThrow(/permission denied/);
    await expect(pool.query('INSERT INTO app.operator_mfa_session (operator_id, session_id) VALUES ($1, $2)', [operators.operatorActiveId, randomUUID()])).rejects.toThrow(/permission denied/);
  });
  it('denies direct result writes by cobil_app without resetting reserved failures', async () => {
    const id = await operator();
    expect(await begin(id)).toBe('OK');
    const appClient = new Client({ ...config, database, user: 'cobil_app' });
    await appClient.connect();
    try {
      for (const success of [true, false, null]) {
        await expect(appClient.query('SELECT app.record_totp_result($1, $2, $3)', [id, step.toString(), success]))
          .rejects.toMatchObject({ code: '42501', message: 'permission denied for function record_totp_result' });
      }
    } finally { await appClient.end(); }
    expect((await admin.query('SELECT failed_attempts, last_used_step FROM app.operator_totp_rate_limit WHERE operator_id = $1', [id])).rows)
      .toEqual([{ failed_attempts: 1, last_used_step: null }]);
    for (const table of ['operator_mfa_session', 'operator_audit']) {
      expect((await admin.query(`SELECT count(*)::int AS n FROM app.${table} WHERE operator_id = $1`, [id])).rows).toEqual([{ n: 0 }]);
    }
  });
  it('reads failure status without changing attempts, lock times or consumed steps', async () => {
    const id = await operator();
    const status = async (operatorId: string | null, at: string | null) =>
      (await pool.query('SELECT app.operator_totp_status($1, $2) AS status', [operatorId, at])).rows;
    expect(await status(id, step.toString())).toEqual([{ status: 'INVALID' }]);
    expect(await begin(id)).toBe('OK');
    const snapshot = () => admin.query('SELECT failed_attempts, locked_until, last_used_step, updated_at FROM app.operator_totp_rate_limit WHERE operator_id = $1', [id]);
    const before = (await snapshot()).rows;
    for (let i = 0; i < 3; i++) expect(await status(id, step.toString())).toEqual([{ status: 'FAILED' }]);
    for (const [operatorId, at] of [[id, null], [id, '-1'], [null, step.toString()], [randomUUID(), step.toString()]]) {
      expect(await status(operatorId, at)).toEqual([{ status: 'INVALID' }]);
    }
    expect((await snapshot()).rows).toEqual(before);
  });
  it('permits a new attempt after lock expiry without erasing consumed steps', async () => {
    const id = await operator();
    expect(await begin(id)).toBe('OK');
    expect(await result(id, true)).toBe('OK');
    await admin.query("UPDATE app.operator_totp_rate_limit SET failed_attempts = 10, locked_until = clock_timestamp() - interval '1 second' WHERE operator_id = $1", [id]);
    expect(await begin(id)).toBe('STEP_REUSED');
    expect(await begin(id, step + 3n)).toBe('OK');
    expect((await admin.query('SELECT failed_attempts, locked_until FROM app.operator_totp_rate_limit WHERE operator_id = $1', [id])).rows).toEqual([{ failed_attempts: 11, locked_until: null }]);
  });
  it('keeps failures across expired locks and doubles lockout up to 24 hours', async () => {
    const id = await operator();
    const lockMinutes = [15, 30, 60, 120, 240, 480, 960, 1440, 1440];
    for (let attempt = 1; attempt <= lockMinutes.length * 10; attempt++) {
      const locks = attempt % 10 === 0;
      expect(await begin(id)).toBe(locks ? 'LOCKED' : 'OK');
      expect(await result(id, false)).toBe(locks ? 'LOCKED' : 'FAILED');
      const state = (await admin.query(`SELECT failed_attempts,
        extract(epoch FROM locked_until - updated_at)::double precision AS lock_seconds
        FROM app.operator_totp_rate_limit WHERE operator_id = $1`, [id])).rows[0];
      expect(state.failed_attempts).toBe(attempt);
      if (locks) {
        const seconds = lockMinutes[attempt / 10 - 1] * 60;
        expect(state.lock_seconds).toBeGreaterThan(seconds - 1);
        expect(state.lock_seconds).toBeLessThanOrEqual(seconds);
        expect(await begin(id)).toBe('LOCKED');
        await admin.query("UPDATE app.operator_totp_rate_limit SET locked_until = clock_timestamp() - interval '1 second' WHERE operator_id = $1", [id]);
      } else expect(state.lock_seconds).toBeNull();
    }
  });
  it('does not approve a session or write an audit when the result status is null', async () => {
    const id = await operator();
    expect(await begin(id)).toBe('OK');
    await admin.query('BEGIN');
    try {
      await admin.query(`CREATE OR REPLACE FUNCTION app.record_totp_result(
        p_operator_id uuid, p_step bigint, p_success boolean
      ) RETURNS text LANGUAGE sql AS $$ SELECT NULL::text $$`);
      const res = await admin.query('SELECT app.complete_operator_mfa($1, $2, $3, $4) AS status',
        [id, step.toString(), randomUUID(), 'ADMIN_MFA_VERIFY']);
      expect(res.rows).toEqual([{ status: null }]);
      expect((await admin.query('SELECT failed_attempts, last_used_step FROM app.operator_totp_rate_limit WHERE operator_id = $1', [id])).rows).toEqual([{ failed_attempts: 1, last_used_step: null }]);
      for (const table of ['operator_mfa_session', 'operator_audit']) {
        expect((await admin.query(`SELECT count(*)::int AS n FROM app.${table} WHERE operator_id = $1`, [id])).rows).toEqual([{ n: 0 }]);
      }
    } finally { await admin.query('ROLLBACK'); }
  });
  it('cannot bind another operator to an approved session and rolls back all related writes', async () => {
    const first = await operator();
    const second = await operator();
    const sessionId = randomUUID();
    expect(await begin(first)).toBe('OK');
    expect(await complete(first, sessionId)).toBe('OK');
    expect(await begin(second)).toBe('OK');
    await expect(complete(second, sessionId)).rejects.toThrow(/AUTH_INVALID/);
    expect((await pool.query('SELECT app.operator_mfa_session_time($1, $2) AS verified_at', [second, sessionId])).rows).toEqual([{ verified_at: null }]);
    expect((await admin.query('SELECT failed_attempts, last_used_step FROM app.operator_totp_rate_limit WHERE operator_id = $1', [second])).rows).toEqual([{ failed_attempts: 1, last_used_step: null }]);
    expect((await admin.query('SELECT count(*)::int AS n FROM app.operator_audit WHERE operator_id = $1', [second])).rows).toEqual([{ n: 0 }]);
  });
});
