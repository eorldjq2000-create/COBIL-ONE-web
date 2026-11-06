import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('Item 3: begin_request 멤버십 상태 및 지점 격리 검증', () => {
  const testDbName = `cobil_pgtest_breq_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let appClient: Client;
  let suspendedUserId: string;
  let inactiveBranchId: string;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);

    // 1. 정지(SUSPENDED) 멤버십 사용자 생성
    suspendedUserId = crypto.randomUUID();
    const suspendedMemberId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, '정지유저')`,
      [suspendedMemberId, seed.companyAId, suspendedUserId]
    );
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, valid_from, status)
       VALUES ($1, $2, $3, CURRENT_DATE, 'SUSPENDED')`,
      [crypto.randomUUID(), seed.companyAId, suspendedMemberId]
    );

    // 2. 비활성(INACTIVE) 지점 생성
    inactiveBranchId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.branch (id, company_id, tax_unit_id, code, name, status)
       VALUES ($1, $2, $3, 'BR_INACT', '폐쇄지점', 'INACTIVE')`,
      [inactiveBranchId, seed.companyAId, seed.taxUnitAId]
    );

    await seeder.end();

    appClient = new Client({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });
    await appClient.connect();
  });

  afterAll(async () => {
    if (appClient) await appClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('비활성/정지(SUSPENDED) 멤버십으로 begin_request 호출 시 거부', async () => {
    await appClient.query('BEGIN');
    try {
      await expect(
        appClient.query('SELECT app.begin_request($1, $2)', [suspendedUserId, seed.companyAId])
      ).rejects.toThrow(/활성.*멤버십.*존재하지 않습니다/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('다른 회사의 지점 ID로 begin_request 호출 시 거부', async () => {
    // Branch belonging to Company B or non-existent branch for Company A
    const foreignBranchId = crypto.randomUUID();
    await appClient.query('BEGIN');
    try {
      await expect(
        appClient.query('SELECT app.begin_request($1, $2, $3)', [
          seed.userAId,
          seed.companyAId,
          foreignBranchId,
        ])
      ).rejects.toThrow(/유효하지 않거나 비활성 지점/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('비활성(INACTIVE) 지점 ID로 begin_request 호출 시 거부', async () => {
    await appClient.query('BEGIN');
    try {
      await expect(
        appClient.query('SELECT app.begin_request($1, $2, $3)', [
          seed.userAId,
          seed.companyAId,
          inactiveBranchId,
        ])
      ).rejects.toThrow(/유효하지 않거나 비활성 지점/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('정상 활성 멤버십 및 유효 지점으로 begin_request 호출 시 성공', async () => {
    await appClient.query('BEGIN');
    try {
      const res = await appClient.query('SELECT app.begin_request($1, $2, $3) as req_id', [
        seed.userAId,
        seed.companyAId,
        seed.branchAId,
      ]);
      expect(res.rows[0].req_id).toBeDefined();
    } finally {
      await appClient.query('ROLLBACK');
    }
  });
});
