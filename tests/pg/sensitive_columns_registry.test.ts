import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { initDefaultResources, getAllResources } from '../../src/server/resources';
import { toResponseRow } from '../../src/server/resources/redact';

describe('tests/pg/sensitive_columns_registry.test.ts — 민감 열 단일 등록부 및 전사 자원 가림 검증', () => {
  const testDbName = `cobil_pgtest_sens_reg_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let seeder: Client;

  beforeAll(async () => {
    initDefaultResources();

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
  });

  afterAll(async () => {
    if (seeder) await seeder.end().catch(() => {});
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('1. crm_lead 테이블의 normalized_email은 audit_event의 before/after에서 [REDACTED] 처리되어야 한다 (F3)', async () => {
    const leadId = crypto.randomUUID();
    const rawEmail = 'prospective-client@example.com';

    // 1. INSERT 실행
    await seeder.query(
      `INSERT INTO app.crm_lead (
        id, company_id, lead_no, name, normalized_email, source, status
      ) VALUES ($1, $2, 'LEAD-SEC-01', '홍길동 고객', $3, 'WEB', 'NEW')`,
      [leadId, seed.companyAId, rawEmail]
    );

    const insertAudit = await seeder.query(
      `SELECT diff_summary FROM app.audit_event
       WHERE company_id = $1 AND resource_type = 'crm_lead' AND resource_id = $2
       ORDER BY occurred_at ASC LIMIT 1`,
      [seed.companyAId, leadId]
    );

    expect(insertAudit.rows.length).toBe(1);
    const insertSummary = insertAudit.rows[0].diff_summary;
    expect(insertSummary.op).toBe('INSERT');
    expect(insertSummary.after.name).toBe('홍길동 고객');
    // 핵심 실패 조건: 기존 0031은 정규식에 email이 없어 원문이 남았음 -> 등록부 기반 [REDACTED] 단언
    expect(insertSummary.after.normalized_email).toBe('[REDACTED]');

    // 2. UPDATE 실행
    await seeder.query(
      `UPDATE app.crm_lead SET name = '홍길동 고객 (연락 완료)' WHERE id = $1`,
      [leadId]
    );

    const updateAudit = await seeder.query(
      `SELECT diff_summary FROM app.audit_event
       WHERE company_id = $1 AND resource_type = 'crm_lead' AND resource_id = $2
       ORDER BY occurred_at DESC LIMIT 1`,
      [seed.companyAId, leadId]
    );

    expect(updateAudit.rows.length).toBe(1);
    const updateSummary = updateAudit.rows[0].diff_summary;
    expect(updateSummary.op).toBe('UPDATE');
    expect(updateSummary.before.normalized_email).toBe('[REDACTED]');
    expect(updateSummary.after.normalized_email).toBe('[REDACTED]');
  });

  it('2. 모든 ResourceDef의 hiddenColumns 목록이 DB 등록부(app.audit_redaction_registry)와 100% 일치해야 한다', async () => {
    const allDefs = getAllResources();
    const expectedPairs = new Set<string>();

    for (const def of allDefs) {
      if (def.table && def.hiddenColumns) {
        for (const col of def.hiddenColumns) {
          expectedPairs.add(`${def.table}.${col}`);
        }
      }
    }

    const regRes = await seeder.query(
      `SELECT table_name, column_name FROM app.audit_redaction_registry`
    );

    const dbPairs = new Set(
      regRes.rows.map((r: { table_name: string; column_name: string }) => `${r.table_name}.${r.column_name}`)
    );

    // DB 등록부에 누락된 항목이 없어야 함
    for (const pair of expectedPairs) {
      expect(dbPairs.has(pair), `DB 등록부에 ${pair} 가 등록되어 있어야 합니다`).toBe(true);
    }
  });

  it('3. 범용 API 응답(toResponseRow)에서 모든 hiddenColumns 및 민감 열이 배제되어야 한다', () => {
    const allDefs = getAllResources();

    for (const def of allDefs) {
      if (!def.hiddenColumns || def.hiddenColumns.length === 0) continue;

      const mockRow: Record<string, any> = {
        id: crypto.randomUUID(),
        status: 'ACTIVE',
      };

      for (const col of def.hiddenColumns) {
        mockRow[col] = 'sensitive_secret_value_123';
      }

      const redacted = toResponseRow(def, mockRow);

      for (const col of def.hiddenColumns) {
        expect(
          redacted[col],
          `리소스 ${def.name}(테이블 ${def.table}) 응답에 hiddenColumn [${col}]이 포함되면 안 됩니다`
        ).toBeUndefined();
      }
    }
  });
});
